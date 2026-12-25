/**
 * [INPUT]: depends on the local Next server, a real signed-up member, real consent/usage tables and global AI provider selection
 * [OUTPUT]: proves an unconfigured AI provider fails at the config gate with 503 AI_NOT_READY before quota reservation, session or message writes
 * [POS]: chat preflight failure flow for the central AI readiness gate; restores the original provider selection
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { getSelectedProviderId, setSelectedProviderId } from "@/lib/ai/platform-selection";
import { connectLocalApp, signInWithPassword, signUpWithPassword, type LocalApp } from "../../support/app-client";

const PASSWORD = "FlowTestPass123!";
const STAMP = Date.now();
const EMAIL = `ai-gate-${STAMP}@gmail.com`;

let server: LocalApp;
let userId = "";
let cookie = "";

beforeAll(async () => {
  server = await connectLocalApp();
  const signedUp = await signUpWithPassword({ origin: server.origin, name: "AI Gate Test", email: EMAIL, password: PASSWORD });
  userId = signedUp.userId;
  await db.user.update({ where: { id: userId }, data: { status: "ACTIVE", role: "USER" } });
  cookie = await signInWithPassword(EMAIL, PASSWORD);
  const { setConsent } = await import("@/features/consent");
  await setConsent(userId, "AI_PROCESSING_INTERNAL", true, "2026-12-20", "flow-test");
  await setConsent(userId, "CROSS_BORDER_AI", true, "2026-12-20", "flow-test");
}, 240_000);

afterAll(async () => {
  if (userId) {
    await db.chatMessage.deleteMany({ where: { session: { userId } } });
    await db.chatSession.deleteMany({ where: { userId } });
    const usageIds = (await db.aiQuotaUsage.findMany({ where: { userId }, select: { id: true } })).map((row) => row.id);
    if (usageIds.length > 0) await db.aiQuotaReservation.deleteMany({ where: { usageId: { in: usageIds } } }).catch(() => undefined);
    await db.aiQuotaUsage.deleteMany({ where: { userId } });
    await db.aiDataConsent.deleteMany({ where: { userId } });
    await db.session.deleteMany({ where: { userId } });
    await db.account.deleteMany({ where: { userId } });
    await db.user.deleteMany({ where: { id: userId } });
  }
  await db.$disconnect();
});

describe("AI readiness preflight gate", () => {
  test("unconfigured provider returns AI_NOT_READY before quota, session or message writes", async () => {
    const originalProvider = await getSelectedProviderId();
    const beforeSessions = await db.chatSession.count({ where: { userId } });
    const beforeMessages = await db.chatMessage.count({ where: { session: { userId } } });
    const usageIds = (await db.aiQuotaUsage.findMany({ where: { userId }, select: { id: true } })).map((row) => row.id);
    const beforeReservations = await db.aiQuotaReservation.count({ where: { usageId: { in: usageIds } } });
    try {
      await setSelectedProviderId("");
      const response = await fetch(`${server.origin}/api/ai/chat`, {
        method: "POST",
        headers: { Cookie: cookie, "Content-Type": "application/json", Origin: server.origin },
        body: JSON.stringify({ assistant: "member", message: "Hello" }),
      });
      const body = (await response.json()) as { code?: string; stage?: string; error?: string };
      expect(response.status).toBe(503);
      expect(body.code).toBe("AI_NOT_READY");
      expect(body.stage).toBe("config");
      expect(await db.chatSession.count({ where: { userId } })).toBe(beforeSessions);
      expect(await db.chatMessage.count({ where: { session: { userId } } })).toBe(beforeMessages);
      expect(await db.aiQuotaReservation.count({ where: { usageId: { in: usageIds } } })).toBe(beforeReservations);
    } finally {
      await setSelectedProviderId(originalProvider);
    }
  });
});
