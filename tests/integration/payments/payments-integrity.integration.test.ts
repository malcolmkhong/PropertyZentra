/**
 * [INPUT]: depends on real Prisma database and the payment/credit service functions
 * [OUTPUT]: proves credit updates serialize without lost updates, payment fulfilment is idempotent under concurrency, and concurrent chat charges never overdraw
 * [POS]: payments and credits integration test; no HTTP or external gateway call
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { applyCreditEvent, chargeChatTokens } from "@/lib/payments/credits";
import { fulfillOrder } from "@/lib/payments/payments";

const STAMP = Date.now().toString(36);
const EMAIL = `payments-integrity-${STAMP}@gmail.com`;
let userId = "";

beforeAll(async () => {
  const user = await db.user.create({
    data: { email: EMAIL, name: "Payments Integrity Test" },
    select: { id: true },
  });
  userId = user.id;
}, 120_000);

afterAll(async () => {
  if (userId) {
    await db.creditTransaction.deleteMany({ where: { userId } }).catch(() => undefined);
    await db.paymentOrder.deleteMany({ where: { userId } }).catch(() => undefined);
    await db.user.deleteMany({ where: { id: userId } }).catch(() => undefined);
  }
  await db.$disconnect();
});

describe("payments and credits integrity", () => {
  test("concurrent credit events do not lose updates", async () => {
    await db.user.update({ where: { id: userId }, data: { credits: 0 } });
    await Promise.all(
      Array.from({ length: 20 }, () => applyCreditEvent({ userId, delta: 10, reason: "ADMIN_ADJUST", note: "parallel test" })),
    );
    const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { credits: true } });
    expect(user.credits).toBe(200);
    const ledger = await db.creditTransaction.findMany({ where: { userId, reason: "ADMIN_ADJUST" }, select: { balanceAfter: true } });
    expect(ledger).toHaveLength(20);
    expect(new Set(ledger.map((row) => row.balanceAfter)).size).toBe(20);
  });

  test("concurrent payment fulfilment credits once", async () => {
    await db.user.update({ where: { id: userId }, data: { credits: 0 } });
    const order = await db.paymentOrder.create({
      data: {
        userId,
        gateway: "STRIPE",
        reference: `PAY-${STAMP}`,
        amountSen: 5000,
        creditsSen: 500,
        status: "PENDING",
      },
      select: { id: true },
    });
    const results = await Promise.all([fulfillOrder(order.id, "session-1"), fulfillOrder(order.id, "session-1")]);
    expect(results.filter((result) => result.fulfilled)).toHaveLength(1);
    expect(results.filter((result) => result.alreadyPaid)).toHaveLength(1);
    const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { credits: true } });
    expect(user.credits).toBe(500);
    const purchases = await db.creditTransaction.count({ where: { userId, reason: "PURCHASE", orderId: order.id } });
    expect(purchases).toBe(1);
    const stored = await db.paymentOrder.findUniqueOrThrow({ where: { id: order.id }, select: { status: true } });
    expect(stored.status).toBe("PAID");
  });

  test("concurrent chat charges never overdraw the balance", async () => {
    await db.user.update({ where: { id: userId }, data: { credits: 100 } });
    const results = await Promise.all([
      chargeChatTokens({ userId, tokens: 1000, senPer1k: 60, note: "parallel charge" }),
      chargeChatTokens({ userId, tokens: 1000, senPer1k: 60, note: "parallel charge" }),
    ]);
    const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { credits: true } });
    expect(user.credits).toBe(0);
    expect(results.reduce((sum, result) => sum + result.chargedSen, 0)).toBe(100);
  });
});
