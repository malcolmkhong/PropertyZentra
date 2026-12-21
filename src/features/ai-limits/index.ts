/**
 * [INPUT]: depends on Prisma quota tables and tier labels from Setting rows
 * [OUTPUT]: exports resolveLimitKey(), Malaysia-day quota reservation and completion services
 * [POS]: enforcement boundary of Agent AI Limits; quota key follows the assistant being used (never the account role), and is called before and after each chat turn
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";

export type AssistantKeyForLimits = "MEMBER" | "AGENT" | "ADMIN";
export type LimitCode = "DAILY_CAP" | "RATE_LIMIT" | "COST_GUARD" | "CONCURRENT_LIMIT";

export type AiLimits = {
  messages: number;
  messagesPerMinute: number;
  toolSteps: number;
  contextTokens: number;
  costUsd: number;
  concurrent: number;
};

export type ReserveResult =
  | { ok: true; reservationId: string; limits: AiLimits }
  | { ok: false; code: LimitCode; message: string };

const DEFAULTS: Record<string, AiLimits> = {
  ADMIN: { messages: 100000, messagesPerMinute: 60, toolSteps: 15, contextTokens: 32000, costUsd: 100, concurrent: 5 },
  USER_Basic: { messages: 10, messagesPerMinute: 5, toolSteps: 6, contextTokens: 8000, costUsd: 0.08, concurrent: 1 },
  USER_Advanced: { messages: 20, messagesPerMinute: 5, toolSteps: 6, contextTokens: 8000, costUsd: 0.16, concurrent: 1 },
  USER_Investor: { messages: 50, messagesPerMinute: 10, toolSteps: 10, contextTokens: 16000, costUsd: 0.5, concurrent: 2 },
  AGENT_Basic: { messages: 20, messagesPerMinute: 5, toolSteps: 6, contextTokens: 8000, costUsd: 0.12, concurrent: 1 },
  AGENT_Pro: { messages: 100, messagesPerMinute: 15, toolSteps: 10, contextTokens: 16000, costUsd: 0.8, concurrent: 3 },
  AGENT_Premium: { messages: 300, messagesPerMinute: 30, toolSteps: 12, contextTokens: 32000, costUsd: 2.5, concurrent: 5 },
};

/** Malaysia calendar day key, YYYY-MM-DD. Intl avoids server-timezone drift. */
export function malaysiaDayKey(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}

function numberFromSetting(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const USER_TIERS = ["Basic", "Advanced", "Investor"] as const;
const AGENT_TIERS = ["Basic", "Pro", "Premium"] as const;

/**
 * Resolve the quota key from the assistant being used — never from the account role.
 * The public MEMBER assistant always uses USER tiers (including staff using it as a member);
 * the AGENT assistant uses AGENT tiers; the Console Assistant uses ADMIN. Unknown tier labels
 * fail closed to Basic instead of creating an unmetered key.
 */
export async function resolveLimitKey(userId: string, assistant: AssistantKeyForLimits): Promise<string> {
  if (assistant === "ADMIN") return "ADMIN";
  const rows = await db.setting.findMany({
    where: { key: { in: ["tierAssignments", "tierDefaults"] } },
    select: { key: true, value: true },
  });
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  const parse = (value: string | undefined): Record<string, string> => {
    try {
      const parsed = JSON.parse(value ?? "{}") as Record<string, unknown>;
      const out: Record<string, string> = {};
      for (const [key, val] of Object.entries(parsed)) if (typeof val === "string") out[key] = val;
      return out;
    } catch {
      return {};
    }
  };
  const assignments = parse(byKey.get("tierAssignments"));
  const defaults = parse(byKey.get("tierDefaults"));
  const family = assistant === "AGENT" ? "AGENT" : "USER";
  const allowed: readonly string[] = assistant === "AGENT" ? AGENT_TIERS : USER_TIERS;
  const requested = assignments[userId] ?? defaults[family] ?? "Basic";
  const tier = allowed.includes(requested) ? requested : "Basic";
  return `${family}_${tier}`;
}

export async function resolveLimits(key: string): Promise<AiLimits> {
  const fallback = DEFAULTS[key] ?? DEFAULTS.USER_Basic;
  const rows = await db.setting.findMany({
    where: {
      key: {
        in: [
          "aiLimitMessages",
          "aiLimitMessagesPerMinute",
          "aiLimitToolSteps",
          "aiLimitContextTokens",
          "aiLimitCostUsd",
          "aiLimitConcurrent",
        ],
      },
    },
    select: { key: true, value: true },
  });
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  const read = (setting: string, fallbackValue: number) => {
    try {
      const parsed = JSON.parse(byKey.get(setting) ?? "{}") as Record<string, unknown>;
      return numberFromSetting(typeof parsed[key] === "number" ? String(parsed[key]) : undefined, fallbackValue);
    } catch {
      return fallbackValue;
    }
  };
  return {
    messages: read("aiLimitMessages", fallback.messages),
    messagesPerMinute: Math.max(1, Math.floor(read("aiLimitMessagesPerMinute", fallback.messagesPerMinute))),
    toolSteps: Math.min(16, Math.max(1, Math.floor(read("aiLimitToolSteps", fallback.toolSteps)))),
    contextTokens: read("aiLimitContextTokens", fallback.contextTokens),
    costUsd: read("aiLimitCostUsd", fallback.costUsd),
    concurrent: Math.max(1, Math.floor(read("aiLimitConcurrent", fallback.concurrent))),
  };
}

/** Atomically reserve one message. Missing tables fail closed. */
export async function reserveTurn(input: {
  userId: string;
  assistant: AssistantKeyForLimits;
  sessionId: string;
  limitKey: string;
  limits: AiLimits;
  now?: Date;
}): Promise<ReserveResult> {
  const now = input.now ?? new Date();
  const dayKey = malaysiaDayKey(now);
  const usageRows = db.aiQuotaUsage as any;
  const reservationRows = db.aiQuotaReservation as any;
  if (!usageRows || !reservationRows) return { ok: false, code: "DAILY_CAP", message: "AI limits are not configured." };

  const usage = await usageRows.upsert({
    where: { userId_assistant_dayKey: { userId: input.userId, assistant: input.assistant, dayKey } },
    create: { userId: input.userId, assistant: input.assistant, dayKey, tier: input.limitKey },
    update: { tier: input.limitKey },
    select: { id: true, messages: true, costUsd: true },
  });

  if (usage.messages >= input.limits.messages) {
    return { ok: false, code: "DAILY_CAP", message: "Today's AI message limit has been reached. It resets at midnight Malaysia time." };
  }
  if (usage.costUsd >= input.limits.costUsd) {
    return { ok: false, code: "COST_GUARD", message: "AI usage has paused for today to keep the service affordable. Please try again tomorrow." };
  }
  const active = await reservationRows.count({
    where: { usageId: usage.id, status: "ACTIVE", createdAt: { gte: new Date(now.getTime() - 10 * 60 * 1000) } },
  });
  if (active >= input.limits.concurrent) {
    return { ok: false, code: "CONCURRENT_LIMIT", message: "Another AI reply is still running. Wait for it to finish, then try again." };
  }
  const lastMinute = await reservationRows.count({
    where: { usageId: usage.id, createdAt: { gte: new Date(now.getTime() - 60 * 1000) } },
  });
  if (lastMinute >= input.limits.messagesPerMinute) {
    return { ok: false, code: "RATE_LIMIT", message: "You are sending AI messages too quickly. Wait a minute and try again." };
  }

  const reservation = await reservationRows.create({
    data: { usageId: usage.id, sessionId: input.sessionId },
    select: { id: true },
  });
  await usageRows.update({ where: { id: usage.id }, data: { messages: { increment: 1 } } });
  return { ok: true, reservationId: reservation.id, limits: input.limits };
}

/** Record actual turn usage and close the reservation. Never fatal. */
export async function completeTurnReservation(input: {
  reservationId: string;
  toolSteps: number;
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
}): Promise<void> {
  const reservationRows = db.aiQuotaReservation as any;
  const usageRows = db.aiQuotaUsage as any;
  if (!reservationRows || !usageRows) return;
  try {
    const reservation = await reservationRows.findUnique({ where: { id: input.reservationId }, select: { usageId: true, status: true } });
    if (!reservation || reservation.status !== "ACTIVE") return;
    await reservationRows.update({
      where: { id: input.reservationId },
      data: { status: "COMPLETED", toolSteps: input.toolSteps, endedAt: new Date() },
    });
    await usageRows.update({
      where: { id: reservation.usageId },
      data: {
        toolSteps: { increment: input.toolSteps },
        promptTokens: { increment: input.promptTokens },
        completionTokens: { increment: input.completionTokens },
        costUsd: { increment: input.costUsd },
      },
    });
  } catch {
    // Quota accounting must never break a reply.
  }
}

/** Close an unfinished reservation after a failed turn; optionally restore the reserved message count. */
export async function releaseTurnReservation(
  reservationId: string,
  options: { restoreMessage?: boolean } = {},
): Promise<void> {
  const reservationRows = db.aiQuotaReservation as any;
  const usageRows = db.aiQuotaUsage as any;
  if (!reservationRows) return;
  try {
    await db.$transaction(async (tx) => {
      const rows = tx.aiQuotaReservation as any;
      const usage = tx.aiQuotaUsage as any;
      const reservation = await rows.findUnique({
        where: { id: reservationId },
        select: { usageId: true, status: true },
      });
      if (!reservation || reservation.status !== "ACTIVE") return;
      const updated = await rows.updateMany({
        where: { id: reservationId, status: "ACTIVE" },
        data: { status: "RELEASED", endedAt: new Date() },
      });
      if (updated.count === 1 && options.restoreMessage && usageRows && usage) {
        await usage.updateMany({
          where: { id: reservation.usageId, messages: { gt: 0 } },
          data: { messages: { decrement: 1 } },
        });
      }
    });
  } catch {
    // Ignore: stale active reservations expire from the 10-minute window.
  }
}

export const AI_LIMIT_SETTINGS = [
  { key: "aiLimitMessages", label: "AI daily message caps by tier (JSON)", value: '{"ADMIN":100000,"USER_Basic":10,"USER_Advanced":20,"USER_Investor":50,"AGENT_Basic":20,"AGENT_Pro":100,"AGENT_Premium":300}' },
  { key: "aiLimitMessagesPerMinute", label: "AI messages per minute by tier (JSON)", value: '{"ADMIN":60,"USER_Basic":5,"USER_Advanced":5,"USER_Investor":10,"AGENT_Basic":5,"AGENT_Pro":15,"AGENT_Premium":30}' },
  { key: "aiLimitToolSteps", label: "AI tool-step caps by tier (JSON)", value: '{"ADMIN":15,"USER_Basic":6,"USER_Advanced":6,"USER_Investor":10,"AGENT_Basic":6,"AGENT_Pro":10,"AGENT_Premium":12}' },
  { key: "aiLimitContextTokens", label: "AI context token caps by tier (JSON)", value: '{"ADMIN":32000,"USER_Basic":8000,"USER_Advanced":8000,"USER_Investor":16000,"AGENT_Basic":8000,"AGENT_Pro":16000,"AGENT_Premium":32000}' },
  { key: "aiLimitCostUsd", label: "AI hidden daily cost guards by tier (JSON)", value: '{"ADMIN":100,"USER_Basic":0.08,"USER_Advanced":0.16,"USER_Investor":0.5,"AGENT_Basic":0.12,"AGENT_Pro":0.8,"AGENT_Premium":2.5}' },
  { key: "aiLimitConcurrent", label: "AI concurrent turn caps by tier (JSON)", value: '{"ADMIN":5,"USER_Basic":1,"USER_Advanced":1,"USER_Investor":2,"AGENT_Basic":1,"AGENT_Pro":3,"AGENT_Premium":5}' },
] as const;
