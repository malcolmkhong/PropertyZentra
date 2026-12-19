/**
 * [INPUT]: depends on the local Next server, real Better Auth sign-up, real Prisma quota tables and POST /api/ai/chat
 * [OUTPUT]: proves an early chat refusal after quota reservation releases the reservation and restores the daily message count
 * [POS]: chat quota lifecycle flow; prevents leaked reservations from blocking users for the 10-minute active window
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { connectLocalApp, signUpWithPassword, type LocalApp } from "../../support/app-client";

const PASSWORD = "ReservationFlow!2026pass";
const STAMP = Date.now().toString(36);
const EMAIL = `reservation-flow-${STAMP}@gmail.com`;
const SESSION_ID = `missing-session-${STAMP}`;

let server: LocalApp;
let userId = "";
let cookie = "";

beforeAll(async () => {
  server = await connectLocalApp();
  const created = await signUpWithPassword({ origin: server.origin, name: "Reservation Flow", email: EMAIL, password: PASSWORD });
  userId = created.userId;
  cookie = created.cookie;
}, 240_000);

afterAll(async () => {
  if (userId) {
    await db.aiQuotaReservation.deleteMany({ where: { sessionId: SESSION_ID } }).catch(() => undefined);
    await db.aiQuotaUsage.deleteMany({ where: { userId } }).catch(() => undefined);
    await db.session.deleteMany({ where: { userId } }).catch(() => undefined);
    await db.account.deleteMany({ where: { userId } }).catch(() => undefined);
    await db.aiDataConsent.deleteMany({ where: { userId } }).catch(() => undefined);
    await db.user.deleteMany({ where: { id: userId } }).catch(() => undefined);
  }
  await db.$disconnect();
});

describe("chat quota reservation release", () => {
  test("an invalid session refusal releases the reservation and message count", async () => {
    const before = await db.aiQuotaUsage.findFirst({ where: { userId, assistant: "MEMBER" }, select: { messages: true } });
    const response = await fetch(`${server.origin}/api/ai/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie, Origin: server.origin },
      body: JSON.stringify({ assistant: "member", message: "Hello there", sessionId: SESSION_ID }),
    });
    expect(response.status).toBe(404);

    const reservation = await db.aiQuotaReservation.findFirst({
      where: { sessionId: SESSION_ID },
      orderBy: { createdAt: "desc" },
      select: { status: true, endedAt: true },
    });
    expect(reservation?.status).toBe("RELEASED");
    expect(reservation?.endedAt).toBeTruthy();

    const after = await db.aiQuotaUsage.findFirst({ where: { userId, assistant: "MEMBER" }, select: { messages: true } });
    expect(after?.messages ?? 0).toBe(before?.messages ?? 0);
  });
});
