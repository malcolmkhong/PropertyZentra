/**
 * [INPUT]: depends on Prisma market/transaction tables, audit logging, public cache invalidation and the central validation parsers
 * [OUTPUT]: exports createMarketStatistic, updateMarketStatistic, deleteMarketStatistic, createTransaction and deleteTransaction
 * [POS]: write service for admin market data and transaction routes; owns input validation, uniqueness checks, audit and cache invalidation
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { invalidatePublicCache, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { ServiceError, isBlank, parseChoice, parseFlag, parseNumberInRange, parseRequiredText } from "@/lib/core/validation";
import { ALLOWED_PROPERTY_TYPES, ALLOWED_TENURE, DEFAULT_MARKET_DATA_SOURCE, MARKET_STAT_SCOPES, isMarketPeriod } from "@/lib/property/server/listing-fields";

type Actor = { id: string; name: string };

function text(value: unknown): string | null {
  return isBlank(value) ? null : String(value).trim();
}

function requiredText(body: Record<string, unknown>, key: string): string {
  const value = text(body[key]);
  if (!value) throw new ServiceError(`Missing required fields: ${key}`, 400, { code: "REQUIRED_FIELD", component: "domain:listings" });
  return value;
}

function requiredNumber(body: Record<string, unknown>, key: string, min = 0, max = 1_000_000_000_000): number {
  if (isBlank(body[key])) throw new ServiceError(`Missing required fields: ${key}`, 400, { code: "REQUIRED_FIELD", component: "domain:listings" });
  const value = parseNumberInRange(body[key], min, max, key);
  if (value === null) throw new ServiceError(`Missing required fields: ${key}`, 400, { code: "REQUIRED_FIELD", component: "domain:listings" });
  return value;
}

function periodField(raw: unknown): string {
  const value = parseRequiredText(raw, "period", 20);
  if (!isMarketPeriod(value)) throw new ServiceError("Invalid period — expected YYYY-MM (e.g. 2025-06)", 400, { code: "INVALID_PERIOD", component: "domain:listings" });
  return value;
}

function scopeField(raw: unknown): string {
  const value = parseChoice(raw, MARKET_STAT_SCOPES, "scope");
  if (!value) throw new ServiceError("Invalid scope", 400, { code: "INVALID_SCOPE", component: "domain:listings" });
  return value;
}

function nonNegativeNumber(raw: unknown, label: string): number {
  if (isBlank(raw)) throw new ServiceError(`${label} is required`, 400, { code: "REQUIRED_FIELD", component: "domain:listings" });
  return parseNumberInRange(raw, 0, 1_000_000_000_000, label) as number;
}

function fullMarketStat(body: Record<string, unknown>) {
  const period = periodField(body.period);
  const scope = scopeField(body.scope);
  const scopeValue = requiredText(body, "scopeValue");
  const medianPrice = nonNegativeNumber(body.medianPrice, "medianPrice");
  const medianPsf = nonNegativeNumber(body.medianPsf, "medianPsf");
  const volumeRaw = parseNumberInRange(body.volume, 0, 1_000_000_000, "volume");
  if (volumeRaw === null || !Number.isInteger(volumeRaw)) throw new ServiceError("volume must be a non-negative whole number", 400, { code: "OUT_OF_RANGE", component: "domain:listings" });
  return {
    period,
    scope,
    scopeValue,
    medianPrice,
    medianPsf,
    volume: volumeRaw,
    yoyChange: parseNumberInRange(body.yoyChange, -100_000, 100_000, "yoyChange"),
    source: text(body.source) ?? DEFAULT_MARKET_DATA_SOURCE,
    verified: parseFlag(body.verified, "verified") ?? false,
  };
}

export async function createMarketStatistic(body: Record<string, unknown>, actor: Actor, upsert: boolean) {
  const data = fullMarketStat(body);
  if (!upsert) {
    const existing = await db.marketStatistic.findUnique({
      where: { period_scope_scopeValue: { period: data.period, scope: data.scope, scopeValue: data.scopeValue } },
      select: { id: true },
    });
    if (existing) throw new ServiceError("A record for this period, scope and scope value already exists. Enable upsert to overwrite it.", 409, { code: "DUPLICATE_MARKET_STAT", component: "domain:listings" });
  }
  const item = upsert
    ? await db.marketStatistic.upsert({
        where: { period_scope_scopeValue: { period: data.period, scope: data.scope, scopeValue: data.scopeValue } },
        update: { medianPrice: data.medianPrice, medianPsf: data.medianPsf, volume: data.volume, yoyChange: data.yoyChange, source: data.source, verified: data.verified },
        create: data,
      })
    : await db.marketStatistic.create({ data });
  await auditLog({ source: "admin", action: upsert ? "update" : "create", message: `Market data ${upsert ? "upserted" : "created"} by ${actor.name}`, meta: { id: item.id, period: data.period, scope: data.scope, scopeValue: data.scopeValue } });
  invalidatePublicCache(PUBLIC_CACHE_TAGS.market, PUBLIC_CACHE_TAGS.areas, PUBLIC_CACHE_TAGS.content);
  return item;
}

export async function updateMarketStatistic(id: string, body: Record<string, unknown>, actor: Actor) {
  const existing = await db.marketStatistic.findUnique({ where: { id } });
  if (!existing) throw new ServiceError("Market data point not found", 404, { code: "NOT_FOUND", component: "domain:listings" });
  const data: Prisma.MarketStatisticUpdateInput = {};
  if ("period" in body) data.period = periodField(body.period);
  if ("scope" in body) data.scope = scopeField(body.scope);
  if ("scopeValue" in body) {
    const v = text(body.scopeValue);
    if (!v) throw new ServiceError("Scope value cannot be empty", 400, { code: "REQUIRED_FIELD", component: "domain:listings" });
    data.scopeValue = v;
  }
  if ("medianPrice" in body) data.medianPrice = nonNegativeNumber(body.medianPrice, "medianPrice");
  if ("medianPsf" in body) data.medianPsf = nonNegativeNumber(body.medianPsf, "medianPsf");
  if ("volume" in body) {
    const v = parseNumberInRange(body.volume, 0, 1_000_000_000, "volume");
    if (v === null || !Number.isInteger(v)) throw new ServiceError("Volume must be a non-negative integer", 400, { code: "OUT_OF_RANGE", component: "domain:listings" });
    data.volume = v;
  }
  if ("yoyChange" in body) data.yoyChange = parseNumberInRange(body.yoyChange, -100_000, 100_000, "yoyChange");
  if ("source" in body) data.source = text(body.source) ?? DEFAULT_MARKET_DATA_SOURCE;
  if ("verified" in body) data.verified = parseFlag(body.verified, "verified") ?? false;
  if (Object.keys(data).length === 0) throw new ServiceError("No fields to update", 400, { code: "NO_CHANGES", component: "domain:listings" });

  const nextPeriod = typeof data.period === "string" ? data.period : existing.period;
  const nextScope = typeof data.scope === "string" ? data.scope : existing.scope;
  const nextScopeValue = typeof data.scopeValue === "string" ? data.scopeValue : existing.scopeValue;
  if (nextPeriod !== existing.period || nextScope !== existing.scope || nextScopeValue !== existing.scopeValue) {
    const clash = await db.marketStatistic.findUnique({ where: { period_scope_scopeValue: { period: nextPeriod, scope: nextScope, scopeValue: nextScopeValue } }, select: { id: true } });
    if (clash && clash.id !== id) throw new ServiceError("A record for this period, scope and scope value already exists", 409, { code: "DUPLICATE_MARKET_STAT", component: "domain:listings" });
  }
  const updated = await db.marketStatistic.update({ where: { id }, data });
  await auditLog({ source: "admin", action: "update", message: `Market data updated by ${actor.name}`, meta: { id, period: updated.period, scope: updated.scope, scopeValue: updated.scopeValue } });
  invalidatePublicCache(PUBLIC_CACHE_TAGS.market, PUBLIC_CACHE_TAGS.areas, PUBLIC_CACHE_TAGS.content);
  return updated;
}

export async function deleteMarketStatistic(id: string, actor: Actor) {
  const existing = await db.marketStatistic.findUnique({ where: { id }, select: { id: true, period: true, scope: true, scopeValue: true } });
  if (!existing) throw new ServiceError("Market data point not found", 404, { code: "NOT_FOUND", component: "domain:listings" });
  await db.marketStatistic.delete({ where: { id } });
  await auditLog({ source: "admin", action: "delete", message: `Market data deleted by ${actor.name}`, meta: { id, period: existing.period, scope: existing.scope, scopeValue: existing.scopeValue } });
  invalidatePublicCache(PUBLIC_CACHE_TAGS.market, PUBLIC_CACHE_TAGS.areas, PUBLIC_CACHE_TAGS.content);
}

export async function createTransaction(body: Record<string, unknown>, actor: Actor) {
  const dateValue = requiredText(body, "date");
  const price = requiredNumber(body, "price", 0);
  const size = requiredNumber(body, "size", 0.01);
  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) throw new ServiceError("Invalid date — expected YYYY-MM-DD", 400, { code: "INVALID_DATE", component: "domain:listings" });
  const propertyType = text(body.propertyType) ?? "CONDOMINIUM";
  if (!ALLOWED_PROPERTY_TYPES.includes(propertyType)) throw new ServiceError("Invalid property type", 400, { code: "INVALID_CHOICE", component: "domain:listings" });
  const tenure = text(body.tenure);
  if (tenure && !ALLOWED_TENURE.includes(tenure)) throw new ServiceError("Invalid tenure", 400, { code: "INVALID_CHOICE", component: "domain:listings" });
  const areaId = text(body.areaId);
  if (areaId && !(await db.area.findUnique({ where: { id: areaId }, select: { id: true } }))) throw new ServiceError("Area not found", 400, { code: "NOT_FOUND", component: "domain:listings" });
  const created = await db.transaction.create({
    data: {
      date, price, psf: price / size, size, propertyType, tenure,
      bedrooms: isBlank(body.bedrooms) ? null : Math.round(Number(body.bedrooms)),
      address: text(body.address), projectName: text(body.projectName), areaId: areaId ?? null,
      state: text(body.state), source: text(body.source) ?? DEFAULT_MARKET_DATA_SOURCE,
      isSample: body.isSample === undefined ? true : Boolean(body.isSample),
    },
    include: { area: { select: { name: true, slug: true } }, project: { select: { name: true } } },
  });
  await auditLog({ source: "admin", action: "create", message: `Transaction created by ${actor.name}`, meta: { id: created.id, date: created.date.toISOString(), price: created.price } });
  invalidatePublicCache(PUBLIC_CACHE_TAGS.market);
  return created;
}

export async function deleteTransaction(id: string, actor: Actor) {
  const existing = await db.transaction.findUnique({ where: { id }, select: { id: true, date: true, price: true } });
  if (!existing) throw new ServiceError("Transaction not found", 404, { code: "NOT_FOUND", component: "domain:listings" });
  await db.transaction.delete({ where: { id } });
  await auditLog({ source: "admin", action: "delete", message: `Transaction deleted by ${actor.name}`, meta: { id, date: existing.date.toISOString(), price: existing.price } });
  invalidatePublicCache(PUBLIC_CACHE_TAGS.market);
}
