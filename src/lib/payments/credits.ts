/**
 * Credits system — balance is held in sen (RM 0.01 units) on User.credits
 * with an append-only CreditTransaction ledger written in the same DB
 * transaction as every balance change. AI chat usage deducts from it;
 * admin allocation and payment gateways top it up.
 */
import { db } from "@/lib/db";

export type CreditReason = "CHAT_USAGE" | "ADMIN_ADJUST" | "PURCHASE" | "WELCOME_GRANT" | "REFUND";

export function formatRM(sen: number): string {
  const sign = sen < 0 ? "-" : "";
  return `${sign}RM ${(Math.abs(sen) / 100).toFixed(2)}`;
}

/** USD cents -> MYR sen using the configurable rate (default 4.70). */
export async function usdToSen(usdCents: number): Promise<number> {
  const row = await db.setting.findUnique({ where: { key: "creditsUsdToMyrRate" } });
  const rate = Number(row?.value) > 0 ? Number(row.value) : 4.7;
  return Math.max(1, Math.round((usdCents / 100) * rate * 100));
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
export async function applyCreditEvent(evt: CreditEvent): Promise<{ balanceAfter: number }> {
  const { balanceAfter } = await db.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: evt.userId }, select: { credits: true } });
    if (!user) throw new Error("User not found");
    const next = user.credits + evt.delta;
    if (next < 0) throw new Error("Insufficient credit balance");
    await tx.user.update({ where: { id: evt.userId }, data: { credits: next } });
    const row = await tx.creditTransaction.create({
      data: {
        userId: evt.userId,
        delta: evt.delta,
        balanceAfter: next,
        reason: evt.reason,
        note: evt.note?.slice(0, 300),
        orderId: evt.orderId,
        actorId: evt.actorId,
      },
      select: { balanceAfter: true },
    });
    return { balanceAfter: row.balanceAfter };
  });
  return { balanceAfter };
}

/**
 * Deduct chat usage. Returns the new balance; never throws on insufficiency —
 * returns null instead so the chat layer can surface a friendly top-up prompt.
 */
export async function deductChatUsage(userId: string, usdCents: number, note: string): Promise<{ balanceAfter: number } | null> {
  const sen = await usdToSen(usdCents);
  const user = await db.user.findUnique({ where: { id: userId }, select: { credits: true } });
  if (!user || user.credits < sen) return null;
  try {
    return await applyCreditEvent({ userId, delta: -sen, reason: "CHAT_USAGE", note });
  } catch {
    return null;
  }
}

/** Grant welcome credits when the balance is still zero (first-time users). */
export async function ensureWelcomeGrant(userId: string): Promise<void> {
  const grantRow = await db.setting.findUnique({ where: { key: "creditsWelcomeGrantSen" } });
  const grantSen = Math.max(0, Math.round(Number(grantRow?.value ?? "500")));
  if (grantSen === 0) return;
  const user = await db.user.findUnique({ where: { id: userId }, select: { credits: true } });
  if (!user || user.credits > 0) return;
  try {
    await applyCreditEvent({ userId, delta: grantSen, reason: "WELCOME_GRANT", note: "Welcome credit" });
  } catch {
    // ignore — non-critical
  }
}

/** Roles exempt from credit deduction (ADMIN by default, configurable). */
export async function isCreditExempt(role: string): Promise<boolean> {
  const row = await db.setting.findUnique({ where: { key: "creditsExemptRoles" } });
  const roles = (row?.value ?? "ADMIN").split(",").map((r) => r.trim()).filter(Boolean);
  return roles.includes(role);
}

export async function isCreditsEnabled(): Promise<boolean> {
  const row = await db.setting.findUnique({ where: { key: "creditsEnabled" } });
  return row?.value !== "false"; // enabled unless explicitly disabled
}
