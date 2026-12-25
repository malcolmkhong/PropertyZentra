/**
 * [INPUT]: depends on Prisma User/CreditTransaction/Setting/ChatMessage rows, AI provider pricing and catalog runtime lookup
 * [OUTPUT]: exports credit pricing, balance charge/adjust/grant helpers, daily free allowance and credit package settings
 * [POS]: single server ledger for credit balances and AI chat charging; skips welcome-grant setup when credits already exist and reads daily free settings in one query
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Balance is held in sen (RM 0.01 units) on User.credits with an append-only CreditTransaction
 * ledger written in the same DB transaction as every balance change. AI chat usage deducts from it
 * (tokens × the model's price per 1,000 tokens); admin allocation and payment gateways top it up.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import {
  DEFAULT_CREDIT_PRICE_KEY,
  DEFAULT_USD_TO_MYR,
  FAST_MODEL_SEN_PER_1K,
  MODEL_CREDIT_PRICES_KEY,
  creditsForTokens,
  parseModelCreditPrices,
  pricingFromCache,
  resolveCreditPrice,
  usdPricingFor,
  type CreditPrice,
  type CreditPriceInput,
  type ModelRef,
  type ModelTier,
} from "@/lib/ai/providers";
import { resolveProviderRuntime } from "@/lib/ai/provider-config";
import { getCatalogModelRuntime } from "@/lib/ai/model-catalog";
import { formatSen, malaysiaDayRange, malaysiaIsoDate } from "@/lib/core/format";
import { ServiceError } from "@/lib/services/service-utils";

export type CreditReason = "CHAT_USAGE" | "ADMIN_ADJUST" | "PURCHASE" | "WELCOME_GRANT" | "REFUND";

/** Signed credit movement in sen ("RM 1.50", "-RM 0.20"); unsigned amounts use formatSen from @/lib/format. */
export function formatSignedSen(sen: number): string {
  return sen < 0 ? `-${formatSen(-sen)}` : formatSen(sen);
}

const USD_TO_MYR_KEY = "creditsUsdToMyrRate";

/** The platform price settings every credit price is resolved with (CreditPriceInput without the model). */
export type CreditPriceSettings = Pick<CreditPriceInput, "adminPrices" | "fastSenPer1k" | "usdToMyr">;

/**
 * The three price settings, read once: admin prices per model (aiModelCreditPrices), the fast-model
 * default (creditsDefaultSenPer1kTokens, 1 sen) and the USD→MYR rate (creditsUsdToMyrRate, 4.70).
 */
export async function readCreditPriceSettings(): Promise<CreditPriceSettings> {
  const rows = await db.setting.findMany({ where: { key: { in: [MODEL_CREDIT_PRICES_KEY, DEFAULT_CREDIT_PRICE_KEY, USD_TO_MYR_KEY] } }, select: { key: true, value: true } });
  const values = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  const fastRaw = values[DEFAULT_CREDIT_PRICE_KEY];
  const usdToMyr = Number(values[USD_TO_MYR_KEY]);
  return {
    adminPrices: parseModelCreditPrices(values[MODEL_CREDIT_PRICES_KEY]),
    fastSenPer1k: fastRaw === undefined || fastRaw.trim() === "" ? FAST_MODEL_SEN_PER_1K : Number(fastRaw),
    usdToMyr: usdToMyr > 0 ? usdToMyr : DEFAULT_USD_TO_MYR,
  };
}

/**
 * The credit price of a chat reply with this model ("provider:model"), in sen per 1,000 tokens:
 * the admin's price, else the fast/strong default raised to the provider's real cost when known
 * (rules in src/lib/ai/providers/credit-pricing.ts). `tier` = the Auto role an assistant gives the model
 * (without an admin price a model tagged "strong" costs the strong default, "fast" the platform default).
 */
export async function creditPriceFor(ref: ModelRef, tier?: ModelTier): Promise<CreditPrice> {
  const separator = ref.indexOf(":");
  const providerId = ref.slice(0, separator);
  const modelId = ref.slice(separator + 1);
  const [settings, { modelsCache }, catalog] = await Promise.all([
    readCreditPriceSettings(),
    resolveProviderRuntime(providerId),
    getCatalogModelRuntime(providerId, modelId),
  ]);
  const usd = catalog?.usd ?? usdPricingFor(modelId, pricingFromCache(modelsCache))?.pricing ?? null;
  return resolveCreditPrice({ ref, ...settings, usd, tier: tier ?? catalog?.tier ?? undefined });
}

export type ChatCharge = { chargedSen: number; balanceAfter: number; unchargedSen: number };

/**
 * Charge one chat reply: max(1, ceil(tokens / 1000 × price)) sen, ledgered as CHAT_USAGE. The reply
 * is always delivered, so when the balance is too small it is taken to 0 sen and the uncharged rest
 * is written in the ledger note (the next message is then stopped by the balance check).
 */
async function lockUserCredits(tx: Prisma.TransactionClient, userId: string): Promise<number> {
  const rows = await tx.$queryRaw<{ credits: number }[]>`SELECT "credits" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
  if (rows.length === 0) throw new Error("User not found");
  return rows[0].credits;
}

export async function chargeChatTokens(input: { userId: string; tokens: number; senPer1k: number; note: string }): Promise<ChatCharge> {
  const dueSen = creditsForTokens(input.tokens, input.senPer1k);
  return db.$transaction(async (tx) => {
    const balance = await lockUserCredits(tx, input.userId);
    const chargedSen = Math.min(dueSen, Math.max(0, balance));
    const unchargedSen = dueSen - chargedSen;
    if (chargedSen === 0) return { chargedSen: 0, balanceAfter: balance, unchargedSen };
    const note = unchargedSen > 0 ? `${input.note} · ${unchargedSen} sen not charged (balance too low)` : input.note;
    const { balanceAfter } = await applyCreditEventInTransaction(tx, { userId: input.userId, delta: -chargedSen, reason: "CHAT_USAGE", note });
    return { chargedSen, balanceAfter, unchargedSen };
  });
}

export type CreditEvent = {
  userId: string;
  delta: number; // sen, may be negative
  reason: CreditReason;
  note?: string;
  orderId?: string;
  actorId?: string;
};

/**
 * Apply one credit event atomically: update balance + write ledger row.
 * Throws when a deduction would drive the balance negative — callers must
 * pre-check sufficiency.
 */
export function applyCreditEvent(evt: CreditEvent): Promise<{ balanceAfter: number }> {
  return db.$transaction((tx) => applyCreditEventInTransaction(tx, evt));
}

/** applyCreditEvent inside a caller's transaction (payment fulfilment marks the order PAID in the same one). */
export async function applyCreditEventInTransaction(tx: Prisma.TransactionClient, evt: CreditEvent): Promise<{ balanceAfter: number }> {
  const current = await lockUserCredits(tx, evt.userId);
  const balanceAfter = current + evt.delta;
  if (balanceAfter < 0) throw new Error("Insufficient credit balance");
  await tx.user.update({ where: { id: evt.userId }, data: { credits: balanceAfter } });
  await tx.creditTransaction.create({
    data: {
      userId: evt.userId,
      delta: evt.delta,
      balanceAfter,
      reason: evt.reason,
      note: evt.note?.slice(0, 300),
      orderId: evt.orderId,
      actorId: evt.actorId,
    },
  });
  return { balanceAfter };
}

/** A refused admin adjustment; message is safe to show, status is the HTTP status. */
export class CreditAdjustError extends ServiceError {
  constructor(message: string, status = 400) { super(message, status, { component: "payments:credits" }); }
}

/**
 * Admin allocation / claw-back (POST /api/admin/credits and the AI credits_adjust tool):
 * non-zero integer sen, never below a zero balance, ledgered as ADMIN_ADJUST with the actor.
 */
export async function adminAdjustCredits(input: { userId?: string | null; delta: unknown; note?: string | null; actorId: string }) {
  if (!input.userId) throw new CreditAdjustError("userId is required");
  const delta = Math.round(Number(input.delta));
  if (!Number.isInteger(delta) || delta === 0) throw new CreditAdjustError("delta must be a non-zero integer amount in sen");
  const target = await db.user.findUnique({ where: { id: input.userId }, select: { id: true, name: true, email: true, credits: true } });
  if (!target) throw new CreditAdjustError("User not found", 404);
  if (target.credits + delta < 0) throw new CreditAdjustError(`Adjustment would leave a negative balance (current ${(target.credits / 100).toFixed(2)} RM)`);
  const { balanceAfter } = await applyCreditEvent({ userId: target.id, delta, reason: "ADMIN_ADJUST", note: input.note?.trim() || undefined, actorId: input.actorId });
  return { userId: target.id, name: target.name, email: target.email, delta, balanceBefore: target.credits, balanceAfter };
}

/** Grant welcome credits once per account (first-time users) — never again after the balance is spent. */
export async function ensureWelcomeGrant(userId: string): Promise<void> {
  const current = await db.user.findUnique({ where: { id: userId }, select: { credits: true } });
  if (!current || current.credits > 0) return;
  const grantRow = await db.setting.findUnique({ where: { key: "creditsWelcomeGrantSen" } });
  const grantSen = Math.max(0, Math.round(Number(grantRow?.value ?? "500")));
  if (grantSen === 0) return;
  try {
    await db.$transaction(async (tx) => {
      const credits = await lockUserCredits(tx, userId);
      if (credits > 0) return;
      const alreadyGranted = await tx.creditTransaction.count({ where: { userId, reason: "WELCOME_GRANT" } });
      if (alreadyGranted > 0) return;
      await applyCreditEventInTransaction(tx, { userId, delta: grantSen, reason: "WELCOME_GRANT", note: "Welcome credit" });
    });
  } catch {
    // ignore — non-critical
  }
}

/** Roles exempt from credit deduction (ADMIN and AGENT by default — owner decision, configurable). */
export async function readCreditExemptRoles(): Promise<string[]> {
  const row = await db.setting.findUnique({ where: { key: "creditsExemptRoles" } });
  return (row?.value ?? "ADMIN,AGENT").split(",").map((r) => r.trim()).filter(Boolean);
}

export async function isCreditExempt(role: string): Promise<boolean> {
  return (await readCreditExemptRoles()).includes(role);
}

const DAILY_FREE_MESSAGES_KEY = "creditsDailyFreeMessages";
const DEFAULT_DAILY_FREE_MESSAGES = 10;
/** How a free reply is marked in ChatMessage.meta (meta.usage.free = true, creditsSen 0). */
export const FREE_REPLY_MARKER = '"free":true';

/**
 * The daily free allowance of a paying user: messages per Malaysia calendar day, how many are left
 * today and when the count starts again (the next midnight in Malaysia, ISO — SMALL-GAPS G17).
 */
export type DailyFreeAllowance = {
  dailyFreeMessages: number;
  freeMessagesLeft: number;
  freeResetsAt: string;
  /** extra daily messages an admin gave this member (included in dailyFreeMessages; 0 = none) — G11 */
  bonusMessages: number;
  /** last Malaysia day (YYYY-MM-DD, inclusive) of the extra messages; null = permanent or none */
  bonusUntil: string | null;
};

/** Setting row with the extra daily messages admins gave members (JSON: userId → DailyBonusEntry); written by the admin tools. */
export const DAILY_BONUS_KEY = "creditsDailyBonus";
/** One member's extra daily messages: `until` is the last Malaysia day (inclusive), null = permanent. */
export type DailyBonusEntry = { extra: number; until: string | null; note?: string; by?: string; at?: string };

function parseDailyBonusValue(value: string | undefined, userId: string, now: Date): { extra: number; until: string | null } | null {
  if (!value) return null;
  try {
    const entry = (JSON.parse(value) as Record<string, Partial<DailyBonusEntry> | undefined>)[userId];
    const extra = entry?.extra;
    if (typeof extra !== "number" || !Number.isInteger(extra) || extra <= 0) return null;
    const until = typeof entry?.until === "string" && /^\d{4}-\d{2}-\d{2}$/.test(entry.until) ? entry.until : null;
    if (until && until < malaysiaIsoDate(now)) return null;
    return { extra: Math.min(extra, 1000), until };
  } catch {
    return null;
  }
}

/** The member's active extra daily messages (an expired or malformed entry counts as none). */
export async function readDailyBonus(userId: string, now = new Date()): Promise<{ extra: number; until: string | null } | null> {
  const row = await db.setting.findUnique({ where: { key: DAILY_BONUS_KEY }, select: { value: true } });
  return parseDailyBonusValue(row?.value, userId, now);
}

/** The next midnight in Malaysia (ISO): when today's free messages start again. */
export function nextFreeReset(now = new Date()): string {
  const today = malaysiaDayRange(malaysiaIsoDate(now));
  return new Date((today?.end.getTime() ?? now.getTime()) + 1).toISOString();
}

/**
 * Owner decision (N7): the first creditsDailyFreeMessages chat replies (default 10, 0 = off) of a
 * paying user per Malaysia calendar day are free — they are stored with creditsSen 0 and
 * meta.usage.free, and those replies are what is counted. Failed replies are not counted. An
 * admin's extra daily messages for the member (DAILY_BONUS_KEY, G11) are added while active.
 */
export async function dailyFreeAllowance(userId: string, now = new Date()): Promise<DailyFreeAllowance> {
  const rows = await db.setting.findMany({
    where: { key: { in: [DAILY_FREE_MESSAGES_KEY, DAILY_BONUS_KEY] } },
    select: { key: true, value: true },
  });
  const values = new Map(rows.map((row) => [row.key, row.value]));
  const raw = values.get(DAILY_FREE_MESSAGES_KEY)?.trim();
  const configured = raw === undefined || raw === "" ? DEFAULT_DAILY_FREE_MESSAGES : Number(raw);
  const bonus = parseDailyBonusValue(values.get(DAILY_BONUS_KEY), userId, now);
  const bonusMessages = bonus?.extra ?? 0;
  const dailyFreeMessages = (Number.isInteger(configured) && configured > 0 ? configured : 0) + bonusMessages;
  const common = { freeResetsAt: nextFreeReset(now), bonusMessages, bonusUntil: bonus?.until ?? null };
  if (dailyFreeMessages === 0) return { dailyFreeMessages: 0, freeMessagesLeft: 0, ...common };
  const today = malaysiaDayRange(malaysiaIsoDate(now));
  const used = await db.chatMessage.count({
    where: { role: "ASSISTANT", createdAt: { gte: today?.start ?? now }, session: { userId }, meta: { contains: FREE_REPLY_MARKER } },
  });
  return { dailyFreeMessages, freeMessagesLeft: Math.max(0, dailyFreeMessages - used), ...common };
}

export async function isCreditsEnabled(): Promise<boolean> {
  const row = await db.setting.findUnique({ where: { key: "creditsEnabled" } });
  return row?.value !== "false"; // enabled unless explicitly disabled
}

export type CreditPackage = { creditsSen: number; priceSen: number };

/**
 * Top-up packages from the creditsPackagesSen setting ("creditsSen:priceSen" pairs, e.g.
 * "500:500,2000:2000"); malformed pairs are skipped. Empty when the setting is missing.
 */
export async function readCreditPackages(): Promise<CreditPackage[]> {
  const row = await db.setting.findUnique({ where: { key: "creditsPackagesSen" } });
  return (row?.value ?? "")
    .split(",")
    .map((pair) => pair.trim().split(":").map((part) => Number(part)))
    .filter(([creditsSen, priceSen]) => Number.isInteger(creditsSen) && creditsSen > 0 && Number.isInteger(priceSen) && priceSen > 0)
    .map(([creditsSen, priceSen]) => ({ creditsSen, priceSen }));
}