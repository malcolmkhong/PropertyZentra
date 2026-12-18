/**
 * [INPUT]: depends on Prisma transactions, listing validation and public cache invalidation
 * [OUTPUT]: market data AI tool executors
 * [POS]: AI market write path; invalidates the public market cache after transaction writes
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
/** Market data tools — transactions, market statistics and banking. */
import { db } from "@/lib/core/db";
import { invalidatePublicCache, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import type { Prisma } from "@prisma/client";
import { ALLOWED_PROPERTY_TYPES, ALLOWED_TENURE, CHOICE_SYNONYMS, DEFAULT_MARKET_DATA_SOURCE, MARKET_STAT_SCOPES, intOrNull, isMarketPeriod, numberOrNull, textOrNull } from "@/lib/property/server/listing-fields";
import { formatRM, malaysiaIsoDate } from "@/lib/core/format";
import { toStringList, parseChoice } from "@/lib/services/service-utils";
import { argText, has, toEnumCode, toFlag, auditAdmin, areaArg, preflightPassed } from "./shared";
import type { ToolArgs, ExecutorMap } from "./types";
import { errorMessage } from "@/lib/core/api-client";

// Admin data-write helpers — coercion and validation shared with the admin API
// routes (src/lib/property/server/listing-fields.ts) so the assistant behaves like the admin UI:
// null / "" clears an optional field, numbers parse like parseFloat, enum
// values are checked against the same allow-lists.
const propertyType = (v: unknown) => parseChoice(v, ALLOWED_PROPERTY_TYPES, "property type", CHOICE_SYNONYMS.propertyType);
const tenure = (v: unknown) => parseChoice(v, ALLOWED_TENURE, "tenure", CHOICE_SYNONYMS.tenure);

const LOAN_TYPES = ["CONVENTIONAL", "ISLAMIC"];

/** One transaction record validated with the POST /api/admin/transactions rules (psf = price / size). */
async function parseTransaction(rec: ToolArgs): Promise<Prisma.TransactionUncheckedCreateInput> {
  const dateValue = textOrNull(rec.date);
  const price = numberOrNull(rec.price);
  const size = numberOrNull(rec.size);
  const missing = [!dateValue && "date", price === null && "price", size === null && "size"].filter(Boolean) as string[];
  if (missing.length > 0) throw new Error(`Missing required fields: ${missing.join(", ")}`);
  const date = new Date(dateValue!);
  if (Number.isNaN(date.getTime())) throw new Error("Invalid date — expected YYYY-MM-DD");
  if (price! < 0 || size! <= 0) throw new Error("Price must be non-negative and size must be positive");
  const type = propertyType(rec.propertyType) ?? "CONDOMINIUM";
  const areaId = await areaArg(rec);
  return {
    date,
    price: price!,
    psf: price! / size!,
    size: size!,
    propertyType: type,
    tenure: tenure(rec.tenure),
    bedrooms: intOrNull(rec.bedrooms),
    address: textOrNull(rec.address),
    projectName: textOrNull(rec.projectName),
    areaId: areaId ?? null,
    state: textOrNull(rec.state),
    source: textOrNull(rec.source) ?? DEFAULT_MARKET_DATA_SOURCE,
    isSample: rec.isSample === undefined ? true : toFlag(rec.isSample),
  };
}

/** Full statistic payload validated with the market-data POST rules (period strictly YYYY-MM). */
function parseMarketStat(args: ToolArgs) {
  const period = textOrNull(args.period);
  const scope = toEnumCode(args.scope);
  const scopeValue = textOrNull(args.scopeValue);
  const medianPrice = numberOrNull(args.medianPrice);
  const medianPsf = numberOrNull(args.medianPsf);
  const volume = intOrNull(args.volume);
  const missing = [
    !period && "period", !scope && "scope", !scopeValue && "scopeValue",
    medianPrice === null && "medianPrice", medianPsf === null && "medianPsf", volume === null && "volume",
  ].filter(Boolean) as string[];
  if (missing.length > 0) throw new Error(`Missing required fields: ${missing.join(", ")}`);
  if (!isMarketPeriod(period!)) throw new Error("Invalid period — expected YYYY-MM (e.g. 2025-06)");
  if (!(MARKET_STAT_SCOPES as readonly string[]).includes(scope!)) throw new Error(`Invalid scope — use one of ${MARKET_STAT_SCOPES.join(", ")}`);
  if (medianPrice! < 0 || medianPsf! < 0 || volume! < 0) throw new Error("Median price, psf and volume cannot be negative");
  return {
    period: period!, scope: scope!, scopeValue: scopeValue!,
    medianPrice: medianPrice!, medianPsf: medianPsf!, volume: volume!,
    yoyChange: numberOrNull(args.yoyChange),
    source: textOrNull(args.source) ?? DEFAULT_MARKET_DATA_SOURCE,
    verified: toFlag(args.verified),
  };
}

type LoanProductFields = {
  name?: string; type?: string; rateFrom?: number; rateTo?: number | null; margin?: number; maxTenure?: number;
  minLoanAmount?: number | null; maxLoanAmount?: number | null; lockInYears?: number | null;
  fees?: string | null; eligibility?: string | null; features?: string | null; sourceUrl?: string | null; active?: boolean;
};

/** Loan product fields — no admin route exists, so rules follow the schema and the seeded data shapes. */
function parseLoanProduct(p: ToolArgs): LoanProductFields {
  const out: LoanProductFields = {};
  if (has(p, "name")) { const v = textOrNull(p.name); if (!v) throw new Error("product.name cannot be empty"); out.name = v; }
  if (has(p, "type")) { const v = toEnumCode(p.type); if (!v || !LOAN_TYPES.includes(v)) throw new Error("product.type must be CONVENTIONAL or ISLAMIC"); out.type = v; }
  if (has(p, "rateFrom")) { const v = numberOrNull(p.rateFrom); if (v === null || v <= 0 || v > 20) throw new Error("product.rateFrom must be a % p.a. between 0 and 20"); out.rateFrom = v; }
  if (has(p, "rateTo")) { const v = numberOrNull(p.rateTo); if (v !== null && (v <= 0 || v > 20)) throw new Error("product.rateTo must be a % p.a. between 0 and 20"); out.rateTo = v; }
  if (has(p, "margin")) { const v = numberOrNull(p.margin); if (v === null || v <= 0 || v > 100) throw new Error("product.margin must be a financing margin % between 0 and 100"); out.margin = v; }
  if (has(p, "maxTenure")) { const v = intOrNull(p.maxTenure); if (v === null || v < 1 || v > 45) throw new Error("product.maxTenure must be between 1 and 45 years"); out.maxTenure = v; }
  for (const k of ["minLoanAmount", "maxLoanAmount"] as const) {
    if (has(p, k)) { const v = numberOrNull(p[k]); if (v !== null && v < 0) throw new Error(`product.${k} cannot be negative`); out[k] = v; }
  }
  if (has(p, "lockInYears")) { const v = intOrNull(p.lockInYears); if (v !== null && v < 0) throw new Error("product.lockInYears cannot be negative"); out.lockInYears = v; }
  if (has(p, "fees")) {
    if (p.fees === null || p.fees === "") out.fees = null;
    else if (!Array.isArray(p.fees)) throw new Error("product.fees must be an array of {label, value}");
    else out.fees = JSON.stringify(p.fees.map((f) => { const o = (f ?? {}) as Record<string, unknown>; return { label: textOrNull(o.label) ?? "", value: textOrNull(o.value) ?? "" }; }).filter((f) => f.label !== ""));
  }
  if (has(p, "features")) out.features = JSON.stringify(toStringList(p.features));
  if (has(p, "eligibility")) out.eligibility = textOrNull(p.eligibility);
  if (has(p, "sourceUrl")) { const v = textOrNull(p.sourceUrl); if (v && !/^https?:\/\//.test(v)) throw new Error("product.sourceUrl must be an http(s) URL"); out.sourceUrl = v; }
  if (has(p, "active")) out.active = toFlag(p.active);
  return out;
}

export const marketExecutors: ExecutorMap = {
  // ---- Writes: transactions (mirror POST /api/admin/transactions; there is no PATCH route) ----
  async transaction_write(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const id = argText(args, "id");
    if (!id) {
      const record = await parseTransaction(args);
      if (ctx.dryRun) return preflightPassed({ target: { label: "New transaction record" } });
      const created = await db.transaction.create({ data: record });
      await auditAdmin(ctx, "create", `Transaction created by ${ctx.userName} (AI assistant)`, { id: created.id, date: created.date.toISOString(), price: created.price });
      invalidatePublicCache(PUBLIC_CACHE_TAGS.market);
      return {
        summary: `Transaction recorded: ${created.propertyType} ${formatRM(created.price)} on ${malaysiaIsoDate(created.date)}, ${created.size} sqft (RM ${created.psf.toFixed(0)} psf)${created.isSample ? " — labelled as sample data" : ""}.`,
        data: { kind: "summary", item: { id: created.id, date: malaysiaIsoDate(created.date), price: formatRM(created.price), psf: Math.round(created.psf) } },
        link: "/admin/transactions",
      };
    }
    const tx = await db.transaction.findUnique({ where: { id } });
    if (!tx) throw new Error("Transaction not found");
    const data: Prisma.TransactionUncheckedUpdateInput = {};
    if (has(args, "date")) {
      const date = new Date(textOrNull(args.date) ?? "");
      if (Number.isNaN(date.getTime())) throw new Error("Invalid date — expected YYYY-MM-DD");
      data.date = date;
    }
    if (has(args, "price") || has(args, "size")) {
      // same rules as create; psf is always recomputed from price / size
      const price = has(args, "price") ? numberOrNull(args.price) : tx.price;
      const size = has(args, "size") ? numberOrNull(args.size) : tx.size;
      if (price === null || size === null) throw new Error("Price and size cannot be empty");
      if (price < 0 || size <= 0) throw new Error("Price must be non-negative and size must be positive");
      data.price = price;
      data.size = size;
      data.psf = price / size;
    }
    if (has(args, "propertyType")) {
      const v = propertyType(args.propertyType);
      if (!v) throw new Error("propertyType cannot be empty");
      data.propertyType = v;
    }
    if (has(args, "tenure")) data.tenure = tenure(args.tenure);
    for (const k of ["address", "projectName", "state"] as const) if (has(args, k)) data[k] = textOrNull(args[k]);
    if (has(args, "bedrooms")) data.bedrooms = intOrNull(args.bedrooms);
    if (has(args, "source")) data.source = textOrNull(args.source) ?? DEFAULT_MARKET_DATA_SOURCE;
    if (has(args, "isSample")) data.isSample = toFlag(args.isSample);
    const areaId = await areaArg(args);
    if (areaId !== undefined) data.areaId = areaId;
    if (Object.keys(data).length === 0) throw new Error("No fields to update");
    if (ctx.dryRun) return preflightPassed({ target: { label: `Transaction ${id}` }, before: tx });
    const updated = await db.transaction.update({ where: { id }, data });
    await auditAdmin(ctx, "update", `Transaction updated by ${ctx.userName} (AI assistant)`, { id, date: updated.date.toISOString(), price: updated.price });
    invalidatePublicCache(PUBLIC_CACHE_TAGS.market);
    return {
      summary: `Transaction ${id} updated (${Object.keys(data).join(", ")}): ${updated.propertyType} ${formatRM(updated.price)} on ${malaysiaIsoDate(updated.date)}, RM ${updated.psf.toFixed(0)} psf.`,
      link: "/admin/transactions",
    };
  },

  async transactions_import(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const records = args.records;
    if (!Array.isArray(records) || records.length === 0) throw new Error("records must be a non-empty array of transaction objects");
    if (records.length > 50) throw new Error(`At most 50 records per import (got ${records.length}) — split the batch`);
    const valid: Prisma.TransactionUncheckedCreateInput[] = [];
    const rejected: { index: number; reason: string }[] = [];
    for (let i = 0; i < records.length; i++) {
      const rec: unknown = records[i];
      if (!rec || typeof rec !== "object" || Array.isArray(rec)) { rejected.push({ index: i + 1, reason: "not an object" }); continue; }
      if ((rec as ToolArgs).id !== undefined) { rejected.push({ index: i + 1, reason: "import only adds records — use transaction_write to update an existing one" }); continue; }
      try {
        valid.push(await parseTransaction(rec as ToolArgs));
      } catch (e) {
        rejected.push({ index: i + 1, reason: errorMessage(e, "invalid record") });
      }
    }
    if (ctx.dryRun) {
      if (valid.length === 0) throw new Error(`None of the ${records.length} record(s) is valid: ${rejected.map((r) => `#${r.index} ${r.reason}`).join("; ")}`);
      return preflightPassed({ target: { label: `${valid.length} new transaction record(s)` }, notes: rejected.map((r) => `Record #${r.index} will be skipped: ${r.reason}`) });
    }
    // Additive only: create the valid rows in one transaction; never update or delete.
    const created = valid.length > 0 ? await db.$transaction(valid.map((data) => db.transaction.create({ data, select: { id: true } }))) : [];
    if (created.length > 0) {
      await auditAdmin(ctx, "import", `${created.length} transaction(s) imported by ${ctx.userName} (AI assistant)`, { created: created.length, rejected: rejected.length, ids: created.map((c) => c.id) });
      invalidatePublicCache(PUBLIC_CACHE_TAGS.market);
    }
    return {
      summary: `Imported ${created.length} of ${records.length} transaction record(s).${rejected.length ? ` Rejected ${rejected.length}: ${rejected.map((r) => `#${r.index} ${r.reason}`).join("; ")}.` : ""}`,
      data: { kind: "summary", item: { created: created.length, rejected } },
      table: rejected.length ? { columns: ["Record #", "Rejected because"], rows: rejected.map((r) => [r.index, r.reason]) } : undefined,
      link: "/admin/transactions",
    };
  },

  // ---- Writes: market statistics (mirror /api/admin/market-data?upsert=1 and /[id] PATCH) ----
  async market_stat_write(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const id = argText(args, "id");
    if (id) {
      const existing = await db.marketStatistic.findUnique({ where: { id } });
      if (!existing) throw new Error("Market data point not found");
      const data: Prisma.MarketStatisticUpdateInput = {};
      if (has(args, "period")) { const v = textOrNull(args.period); if (!v || !isMarketPeriod(v)) throw new Error("Invalid period — expected YYYY-MM (e.g. 2025-06)"); data.period = v; }
      if (has(args, "scope")) { const v = toEnumCode(args.scope); if (!v || !(MARKET_STAT_SCOPES as readonly string[]).includes(v)) throw new Error(`Invalid scope — use one of ${MARKET_STAT_SCOPES.join(", ")}`); data.scope = v; }
      if (has(args, "scopeValue")) { const v = textOrNull(args.scopeValue); if (!v) throw new Error("Scope value cannot be empty"); data.scopeValue = v; }
      for (const k of ["medianPrice", "medianPsf"] as const) {
        if (has(args, k)) { const v = numberOrNull(args[k]); if (v === null || v < 0) throw new Error(`${k} must be a non-negative number`); data[k] = v; }
      }
      if (has(args, "volume")) { const v = intOrNull(args.volume); if (v === null || v < 0) throw new Error("Volume must be a non-negative integer"); data.volume = v; }
      if (has(args, "yoyChange")) data.yoyChange = numberOrNull(args.yoyChange);
      if (has(args, "source")) data.source = textOrNull(args.source) ?? DEFAULT_MARKET_DATA_SOURCE;
      if (has(args, "verified")) data.verified = toFlag(args.verified);
      if (Object.keys(data).length === 0) throw new Error("No fields to update");
      if (ctx.dryRun) return preflightPassed({ target: { label: `${existing.scopeValue} (${existing.scope}) ${existing.period}` }, before: existing });
      // Guard the compound unique key when period / scope / scopeValue change
      const period = typeof data.period === "string" ? data.period : existing.period;
      const scope = typeof data.scope === "string" ? data.scope : existing.scope;
      const scopeValue = typeof data.scopeValue === "string" ? data.scopeValue : existing.scopeValue;
      if (period !== existing.period || scope !== existing.scope || scopeValue !== existing.scopeValue) {
        const clash = await db.marketStatistic.findUnique({ where: { period_scope_scopeValue: { period, scope, scopeValue } }, select: { id: true } });
        if (clash && clash.id !== id) throw new Error("A record for this period, scope and scope value already exists");
      }
      const updated = await db.marketStatistic.update({ where: { id }, data });
      await auditAdmin(ctx, "update", `Market data updated by ${ctx.userName} (AI assistant)`, { id, period: updated.period, scope: updated.scope, scopeValue: updated.scopeValue });
      return { summary: `Market statistic ${updated.scopeValue} (${updated.scope}) ${updated.period} updated: ${Object.keys(data).join(", ")}.`, link: "/admin/market-data" };
    }
    const stat = parseMarketStat(args);
    const key = { period_scope_scopeValue: { period: stat.period, scope: stat.scope, scopeValue: stat.scopeValue } };
    const prior = await db.marketStatistic.findUnique({ where: key });
    if (ctx.dryRun) return preflightPassed({ target: { label: `${stat.scopeValue} (${stat.scope}) ${stat.period}${prior ? "" : " ? new record"}` }, before: prior ?? undefined });
    const item = await db.marketStatistic.upsert({
      where: key,
      // optional fields the model omitted keep their stored value (the admin form always resubmits them)
      update: {
        medianPrice: stat.medianPrice,
        medianPsf: stat.medianPsf,
        volume: stat.volume,
        ...(has(args, "yoyChange") ? { yoyChange: stat.yoyChange } : {}),
        ...(has(args, "source") ? { source: stat.source } : {}),
        ...(has(args, "verified") ? { verified: stat.verified } : {}),
      },
      create: stat,
    });
    await auditAdmin(ctx, "update", `Market data upserted by ${ctx.userName} (AI assistant)`, { id: item.id, period: stat.period, scope: stat.scope, scopeValue: stat.scopeValue });
    return {
      summary: `${prior ? "Updated" : "Created"} market statistic ${item.scopeValue} (${item.scope}) ${item.period}: median ${formatRM(item.medianPrice)}, RM ${item.medianPsf.toFixed(0)} psf, ${item.volume} transaction(s)${item.yoyChange !== null ? `, YoY ${item.yoyChange}%` : ""}${item.verified ? ", verified" : ""}.`,
      data: { kind: "summary", item: { id: item.id, period: item.period, scope: item.scope, scopeValue: item.scopeValue, medianPrice: item.medianPrice, medianPsf: item.medianPsf, volume: item.volume } },
      link: "/admin/market-data",
    };
  },

  // ---- Writes: banking (no admin route — Bank / LoanProduct written directly) ----
  async banking_write(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    if (!args.bank || typeof args.bank !== "object" || Array.isArray(args.bank)) throw new Error("bank {code, name?, website?, blr?, benchmark?, description?} is required");
    const bankArgs = args.bank as ToolArgs;
    const code = textOrNull(bankArgs.code)?.toUpperCase().replace(/\s+/g, "_");
    if (!code) throw new Error("bank.code is required (e.g. MAYBANK, CIMB, PBB)");
    const bankFields: { name?: string; website?: string | null; blr?: number | null; benchmark?: string | null; description?: string | null } = {};
    if (has(bankArgs, "name")) { const v = textOrNull(bankArgs.name); if (!v) throw new Error("bank.name cannot be empty"); bankFields.name = v; }
    if (has(bankArgs, "website")) { const v = textOrNull(bankArgs.website); if (v && !/^https?:\/\//.test(v)) throw new Error("bank.website must be an http(s) URL"); bankFields.website = v; }
    if (has(bankArgs, "blr")) { const v = numberOrNull(bankArgs.blr); if (v !== null && (v <= 0 || v > 20)) throw new Error("bank.blr must be a % between 0 and 20"); bankFields.blr = v; }
    if (has(bankArgs, "benchmark")) bankFields.benchmark = textOrNull(bankArgs.benchmark);
    if (has(bankArgs, "description")) bankFields.description = textOrNull(bankArgs.description);
    const hasProduct = args.product !== undefined && args.product !== null;
    if (hasProduct && (typeof args.product !== "object" || Array.isArray(args.product))) throw new Error("product must be an object");
    const pArgs = (hasProduct ? args.product : {}) as ToolArgs;
    const loanProduct = hasProduct ? parseLoanProduct(pArgs) : null; // validated before anything is written
    const productId = textOrNull(pArgs.id);
    const existingBank = await db.bank.findUnique({ where: { code } });
    if (!existingBank && !bankFields.name) throw new Error(`Bank "${code}" does not exist yet — bank.name is required to create it`);
    if (productId) {
      const target = await db.loanProduct.findUnique({ where: { id: productId }, select: { bankId: true } });
      if (!target || target.bankId !== existingBank?.id) throw new Error(`Loan product "${productId}" not found under bank ${code}`);
    }
    if (ctx.dryRun) return preflightPassed({ target: { label: existingBank ? `Bank ${existingBank.name}` : `New bank ${code}` }, before: existingBank ?? undefined });
    const now = new Date();

    // Bank + product in one transaction so a bad product never leaves a half-written bank.
    const { bank, product, productCreated } = await db.$transaction(async (tx) => {
      const savedBank = existingBank
        ? await tx.bank.update({ where: { id: existingBank.id }, data: { ...bankFields, lastVerified: now } })
        : await tx.bank.create({ data: { ...bankFields, code, name: bankFields.name!, lastVerified: now } });
      if (!loanProduct) return { bank: savedBank, product: null, productCreated: false };
      const target = productId
        ? await tx.loanProduct.findUnique({ where: { id: productId } })
        : loanProduct.name ? await tx.loanProduct.findFirst({ where: { bankId: savedBank.id, name: loanProduct.name } }) : null;
      if (productId && (!target || target.bankId !== savedBank.id)) throw new Error(`Loan product "${productId}" not found under bank ${code}`);
      const rateFrom = loanProduct.rateFrom ?? target?.rateFrom;
      const rateTo = loanProduct.rateTo !== undefined ? loanProduct.rateTo : target?.rateTo;
      if (rateFrom !== undefined && rateTo != null && rateTo < rateFrom) throw new Error("product.rateTo cannot be lower than rateFrom");
      const minLoan = loanProduct.minLoanAmount !== undefined ? loanProduct.minLoanAmount : target?.minLoanAmount;
      const maxLoan = loanProduct.maxLoanAmount !== undefined ? loanProduct.maxLoanAmount : target?.maxLoanAmount;
      if (minLoan != null && maxLoan != null && maxLoan < minLoan) throw new Error("product.maxLoanAmount cannot be lower than minLoanAmount");
      if (target) {
        const updatedProduct = await tx.loanProduct.update({ where: { id: target.id }, data: { ...loanProduct, lastVerified: now } });
        return { bank: savedBank, product: updatedProduct, productCreated: false };
      }
      const missing = (["name", "type", "rateFrom", "margin", "maxTenure"] as const).filter((k) => loanProduct[k] === undefined);
      if (missing.length > 0) throw new Error(`A new loan product needs ${missing.map((k) => `product.${k}`).join(", ")}`);
      const createdProduct = await tx.loanProduct.create({
        data: { ...loanProduct, bankId: savedBank.id, name: loanProduct.name!, type: loanProduct.type!, rateFrom: loanProduct.rateFrom!, margin: loanProduct.margin!, maxTenure: loanProduct.maxTenure!, lastVerified: now },
      });
      return { bank: savedBank, product: createdProduct, productCreated: true };
    });

    await auditAdmin(ctx,
      existingBank ? "update" : "create",
      `Bank ${code} ${existingBank ? "updated" : "created"} by ${ctx.userName} (AI assistant)${product ? ` — loan product "${product.name}" ${productCreated ? "created" : "updated"}` : ""}`,
      { bankId: bank.id, code, productId: product?.id ?? null },
    );
    return {
      summary: `${existingBank ? "Updated" : "Created"} bank ${bank.name} (${code})${product ? `; loan product "${product.name}" ${productCreated ? "created" : "updated"} — ${product.type}, ${product.rateTo ? `${product.rateFrom}% - ${product.rateTo}%` : `from ${product.rateFrom}%`}, margin ${product.margin}%, up to ${product.maxTenure} years${product.active ? "" : " (inactive)"}` : ""}. Marked as verified today.`,
      data: { kind: "summary", item: { bankId: bank.id, code, productId: product?.id ?? null } },
      link: "/home-loan",
    };
  },
};
