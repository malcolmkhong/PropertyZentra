/**
 * Market data reads — transaction summary, market statistics and bank loan rates.
 * Rows are sorted exactly as their label says and carry their record ids; every result
 * states how many rows exist in total so the model knows whether the list is complete.
 */
import { db } from "@/lib/core/db";
import type { Prisma } from "@prisma/client";
import { ALLOWED_PROPERTY_TYPES, CHOICE_SYNONYMS, MARKET_STAT_SCOPES, slugify } from "@/lib/property/server/listing-fields";
import { formatDate, formatRM, formatPeriod, malaysiaDayRange, malaysiaIsoDate } from "@/lib/core/format";
import { parseChoice } from "@/lib/services/service-utils";
import { argText, argNumber, argFlag, codeLabel, countText, limitArg, rejectUnknownArgs } from "./shared";
import type { ExecutorMap } from "./types";

const SCOPE_WORDS: Record<string, string> = { COUNTRY: "NATIONAL", MALAYSIA: "NATIONAL", NATIONWIDE: "NATIONAL", NATION: "NATIONAL", REGION: "STATE", PROPERTY_TYPE: "TYPE", NEIGHBOURHOOD: "AREA", NEIGHBORHOOD: "AREA", LOCALITY: "AREA" };
const SCOPE_RANK: Record<string, number> = { NATIONAL: 0, STATE: 1, AREA: 2, TYPE: 3 };
const STAT_SORTS = ["SCOPE", "PERIOD", "MEDIAN_DESC", "MEDIAN_ASC", "PSF_DESC", "PSF_ASC", "VOLUME_DESC"];
const STAT_SORT_WORDS: Record<string, string> = { NEWEST: "PERIOD", LATEST: "PERIOD", DATE: "PERIOD", HIGHEST: "MEDIAN_DESC", MOST_EXPENSIVE: "MEDIAN_DESC", LOWEST: "MEDIAN_ASC", CHEAPEST: "MEDIAN_ASC", PSF: "PSF_DESC", VOLUME: "VOLUME_DESC" };
const SORT_LABEL: Record<string, string> = {
  SCOPE: "scope (national, state, area, property type), then name", PERIOD: "period, newest first", MEDIAN_DESC: "median price, highest first",
  MEDIAN_ASC: "median price, lowest first", PSF_DESC: "median psf, highest first", PSF_ASC: "median psf, lowest first", VOLUME_DESC: "transaction volume, highest first",
};
const LOAN_TYPES = ["CONVENTIONAL", "ISLAMIC"];

type Stat = Prisma.MarketStatisticGetPayload<object>;

function compareStats(sort: string): (a: Stat, b: Stat) => number {
  const byScope = (a: Stat, b: Stat) => (SCOPE_RANK[a.scope] ?? 9) - (SCOPE_RANK[b.scope] ?? 9) || a.scopeValue.localeCompare(b.scopeValue);
  switch (sort) {
    case "PERIOD": return (a, b) => b.period.localeCompare(a.period) || byScope(a, b);
    case "MEDIAN_DESC": return (a, b) => b.medianPrice - a.medianPrice;
    case "MEDIAN_ASC": return (a, b) => a.medianPrice - b.medianPrice;
    case "PSF_DESC": return (a, b) => b.medianPsf - a.medianPsf;
    case "PSF_ASC": return (a, b) => a.medianPsf - b.medianPsf;
    case "VOLUME_DESC": return (a, b) => b.volume - a.volume;
    default: return (a, b) => byScope(a, b) || b.period.localeCompare(a.period);
  }
}

const rate = (p: { rateFrom: number; rateTo: number | null }) => (p.rateTo ? `${p.rateFrom.toFixed(2)}% – ${p.rateTo.toFixed(2)}%` : `from ${p.rateFrom.toFixed(2)}%`);

export const marketReadExecutors: ExecutorMap = {
  async transactions_summary(args) {
    rejectUnknownArgs(args, ["year", "propertyType"]);
    const year = argNumber(args, "year");
    const where: Prisma.TransactionWhereInput = {};
    if (year) {
      // the calendar year in Malaysia time
      const start = malaysiaDayRange(`${year}-01-01`)?.start;
      const nextStart = malaysiaDayRange(`${year + 1}-01-01`)?.start;
      if (!start || !nextStart) throw new Error("year must be a 4-digit year, e.g. 2025");
      where.date = { gte: start, lt: nextStart };
    }
    const propertyType = parseChoice(args.propertyType, ALLOWED_PROPERTY_TYPES, "property type", CHOICE_SYNONYMS.propertyType);
    if (propertyType) where.propertyType = propertyType;
    const [total, avg, byType, range] = await Promise.all([
      db.transaction.count({ where }),
      db.transaction.aggregate({ where, _avg: { price: true, psf: true }, _max: { price: true }, _min: { price: true } }),
      db.transaction.groupBy({ by: ["propertyType"], where, _count: { _all: true }, _avg: { price: true, psf: true }, orderBy: { _count: { propertyType: "desc" } } }),
      db.transaction.aggregate({ _min: { date: true }, _max: { date: true } }),
    ]);
    const available = range._min.date && range._max.date ? ` Records available: ${formatDate(range._min.date)} – ${formatDate(range._max.date)}.` : "";
    return {
      summary: `${total} transaction record(s)${year ? ` in ${year}` : " (all years)"}${propertyType ? ` for ${codeLabel(propertyType)}` : ""}.${available} Average price ${avg._avg.price ? formatRM(avg._avg.price) : "—"}, average ${avg._avg.psf ? `RM ${avg._avg.psf.toFixed(0)}` : "—"} psf, range ${formatRM(avg._min.price)} – ${formatRM(avg._max.price)}. By property type (most records first): ${byType.map((t) => `${codeLabel(t.propertyType)} ${t._count._all} (avg ${formatRM(t._avg.price ?? 0)}, RM ${(t._avg.psf ?? 0).toFixed(0)} psf)`).join("; ") || "none"}.`,
      // raw numbers for the UI (market-kpis); the model reads the summary
      data: {
        kind: "summary",
        item: {
          count: total, avgPrice: avg._avg.price, avgPsf: avg._avg.psf, minPrice: avg._min.price, maxPrice: avg._max.price,
          year: year ?? null, propertyType: propertyType ?? null,
          // the dates of all records (whatever the filters), as "Records available" in the summary
          availableFrom: range._min.date ? malaysiaIsoDate(range._min.date) : null, availableTo: range._max.date ? malaysiaIsoDate(range._max.date) : null,
        },
        byType: byType.map((t) => ({ propertyType: t.propertyType, label: codeLabel(t.propertyType), count: t._count._all, avgPrice: t._avg.price, avgPsf: t._avg.psf })),
      },
      table: byType.length ? { columns: ["Property type", "Count", "Avg price"], rows: byType.map((t) => [codeLabel(t.propertyType), t._count._all, formatRM(t._avg.price ?? 0)]) } : undefined,
      link: "/market-intelligence",
    };
  },

  async market_stats_get(args) {
    rejectUnknownArgs(args, ["scope", "scopeValue", "period", "year", "months", "latest", "sort", "limit"]);
    const scope = parseChoice(args.scope, MARKET_STAT_SCOPES, "scope", SCOPE_WORDS);
    const scopeValue = argText(args, "scopeValue");
    const period = argText(args, "period");
    const year = argNumber(args, "year");
    const months = argNumber(args, "months");
    if (months !== undefined && !(months >= 1 && months <= 60)) throw new Error("months must be 1-60 (the latest months of each series, for a trend)");
    const latest = argFlag(args, "latest") ?? (!period && year === undefined && months === undefined);
    const sort = parseChoice(args.sort, STAT_SORTS, "sort", STAT_SORT_WORDS) ?? (latest || months !== undefined ? "SCOPE" : "PERIOD");
    const seriesWhere: Prisma.MarketStatisticWhereInput = {
      ...(scope ? { scope } : {}),
      // AREA rows store the area slug ("mont-kiara"), so "Mont Kiara" matches too
      ...(scopeValue ? { OR: [{ scopeValue: { contains: scopeValue } }, { scopeValue: { contains: slugify(scopeValue) || scopeValue } }] } : {}),
    };
    const where: Prisma.MarketStatisticWhereInput = { ...seriesWhere, ...(period ? { period } : year !== undefined ? { period: { startsWith: String(Math.round(year)) } } : {}) };
    const [range, found] = await Promise.all([
      db.marketStatistic.aggregate({ where: seriesWhere, _min: { period: true }, _max: { period: true } }),
      db.marketStatistic.findMany({ where, orderBy: { period: "desc" }, take: 2000 }),
    ]);
    let rows = found;
    if (months !== undefined) {
      // the latest N periods of every series (scope + scope value), newest first
      const perSeries = new Map<string, number>();
      rows = rows.filter((s) => { const key = `${s.scope}|${s.scopeValue}`; const n = (perSeries.get(key) ?? 0) + 1; perSeries.set(key, n); return n <= months; });
    } else if (latest) {
      // newest period of every series (scope + scope value)
      const seen = new Set<string>();
      rows = rows.filter((s) => { const key = `${s.scope}|${s.scopeValue}`; if (seen.has(key)) return false; seen.add(key); return true; });
    }
    rows.sort(compareStats(sort));
    const take = limitArg(args, months !== undefined ? 60 : 15, 60);
    const shown = rows.slice(0, take);
    const shownAreas = await db.area.findMany({ where: { slug: { in: shown.filter((s) => s.scope === "AREA").map((s) => s.scopeValue) } }, select: { slug: true, name: true, state: true } });
    const areaNames = Object.fromEntries(shownAreas.map((a) => [a.slug, a.name]));
    const areaStates = Object.fromEntries(shownAreas.map((a) => [a.slug, a.state]));
    const nameOf = (s: Stat) => (areaNames[s.scopeValue] ? `${areaNames[s.scopeValue]} (${s.scopeValue})` : codeLabel(s.scopeValue));
    const shownName = (s: Stat) => areaNames[s.scopeValue] ?? codeLabel(s.scopeValue);
    const filters = [scope && codeLabel(scope), scopeValue && `"${scopeValue}"`, period ?? (year !== undefined ? String(year) : null), months !== undefined ? `latest ${months} month(s) of each series` : latest ? "latest period of each series" : null].filter(Boolean).join(", ");
    const available = range._max.period ? ` Data available: ${formatPeriod(range._min.period ?? range._max.period)} – ${formatPeriod(range._max.period)}${(period || year !== undefined) && !rows.some((s) => s.period === range._max.period) ? " (newer periods exist than the ones asked for)" : ""}.` : "";
    return {
      summary: shown.length
        ? `Market statistics${filters ? ` (${filters})` : ""}, sorted by ${SORT_LABEL[sort]}: ${countText(shown.length, rows.length, "record(s)")}.${available}\n${shown.map((s, i) => `${i + 1}. ${codeLabel(s.scope)} ${nameOf(s)}, ${formatPeriod(s.period)} (${s.period}): median ${formatRM(s.medianPrice)}, RM ${s.medianPsf.toFixed(0)} psf, ${s.volume.toLocaleString("en-MY")} transaction(s)${s.yoyChange !== null ? `, YoY ${s.yoyChange > 0 ? "+" : ""}${s.yoyChange}%` : ""}, source ${s.source}${s.verified ? " (verified)" : ""} · id ${s.id}`).join("\n")}`
        : `No market statistics recorded${filters ? ` for ${filters}` : ""}.${available} Scopes in use: ${MARKET_STAT_SCOPES.join(", ")}.`,
      table: shown.length ? { columns: ["Scope", "Name", "Period", "Median", "PSF", "Volume"], rows: shown.map((s) => [codeLabel(s.scope), shownName(s), formatPeriod(s.period), formatRM(s.medianPrice), Math.round(s.medianPsf), s.volume]) } : undefined,
      // raw rows for the UI (market-trend, market-kpis, area-compare), in table order; the model reads the summary
      data: {
        kind: "market_series",
        sort,
        latest,
        ...(months !== undefined ? { months } : {}),
        total: rows.length,
        rows: shown.map((s) => ({
          id: s.id, scope: s.scope, scopeValue: s.scopeValue, name: shownName(s), ...(areaStates[s.scopeValue] ? { state: areaStates[s.scopeValue] } : {}),
          period: s.period, medianPrice: s.medianPrice, medianPsf: s.medianPsf, volume: s.volume, yoy: s.yoyChange,
        })),
      },
      link: "/market-intelligence",
    };
  },

  async bank_rates_get(args) {
    rejectUnknownArgs(args, ["type", "bank", "limit"]);
    const type = parseChoice(args.type, LOAN_TYPES, "loan type", { CONVENTIONAL_LOAN: "CONVENTIONAL", ISLAMIC_FINANCING: "ISLAMIC", SHARIAH: "ISLAMIC", I: "ISLAMIC" });
    const bank = argText(args, "bank");
    const where: Prisma.LoanProductWhereInput = {
      active: true,
      ...(type ? { type } : {}),
      ...(bank ? { bank: { OR: [{ name: { contains: bank } }, { code: { contains: bank.toUpperCase() } }] } } : {}),
    };
    const [total, banks, products] = await Promise.all([
      db.loanProduct.count({ where }),
      db.loanProduct.groupBy({ by: ["bankId"], where }),
      db.loanProduct.findMany({
        where,
        orderBy: [{ rateFrom: "asc" }, { rateTo: "asc" }, { name: "asc" }],
        take: limitArg(args, 50, 50),
        select: { id: true, name: true, type: true, rateFrom: true, rateTo: true, margin: true, maxTenure: true, lastVerified: true, bank: { select: { name: true, code: true } } },
      }),
    ]);
    const lowest = products.filter((p) => p.rateFrom === products[0]?.rateFrom);
    return {
      summary: products.length
        ? `${total} active home-loan product(s) from ${banks.length} bank(s)${type ? ` (${codeLabel(type)})` : ""}${bank ? ` matching "${bank}"` : ""}, sorted by rate, lowest first — ${countText(products.length, total, "product(s)")}. Lowest: ${lowest.map((p) => `${p.bank.name} ${p.name}`).join(" and ")} at ${products[0].rateFrom.toFixed(2)}%.\n${products.map((p, i) => `${i + 1}. ${p.bank.name} — ${p.name} (${codeLabel(p.type)}): ${rate(p)}, margin up to ${p.margin}%, up to ${p.maxTenure} years · id ${p.id}`).join("\n")}`
        : `No active loan products${type ? ` of type ${type}` : ""}${bank ? ` for "${bank}"` : ""}.`,
      table: products.length ? { columns: ["Bank", "Product", "Type", "Rate"], rows: products.map((p) => [p.bank.name, p.name, codeLabel(p.type), rate(p)]) } : undefined,
      // raw rows for the UI (bank-rates), in table order; the model reads the summary
      data: {
        kind: "loan_products",
        total,
        banks: banks.length,
        type: type ?? null,
        bank: bank ?? null,
        rows: products.map((p) => ({
          id: p.id, bank: p.bank.name, bankCode: p.bank.code, name: p.name, type: p.type, typeLabel: codeLabel(p.type),
          rateFrom: p.rateFrom, rateTo: p.rateTo, margin: p.margin, maxTenure: p.maxTenure, lastVerified: p.lastVerified ? p.lastVerified.toISOString() : null,
        })),
      },
      link: "/home-loan",
    };
  },
};
