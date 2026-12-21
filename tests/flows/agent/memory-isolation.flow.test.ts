/**
 * Workflow integration tests for agent and agency memory isolation.
 * Real Next.js server, real Better Auth cookies, real Neon memory rows.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { connectLocalApp, signUpWithPassword, testClientIp, type LocalApp } from "../../support/app-client";

const PASSWORD = "workflow-admin-pass-2026";
const STAMP = Date.now();
const AGENCY_A = `Agency A ${STAMP}`;
const AGENCY_B = `Agency B ${STAMP}`;
const EMAILS = {
  a1: `agent-a1-${STAMP}@gmail.com`,
  a2: `agent-a2-${STAMP}@gmail.com`,
  b1: `agent-b1-${STAMP}@gmail.com`,
};

let server: LocalApp;
const cookies: Record<keyof typeof EMAILS, string> = { a1: "", a2: "", b1: "" };
const userIds: Record<keyof typeof EMAILS, string> = { a1: "", a2: "", b1: "" };
const agencyKey = `shared agency note ${STAMP}`;
const privateKey = `private agent note ${STAMP}`;

async function createAgent(key: keyof typeof EMAILS, agency: string) {
  const email = EMAILS[key];
  await signUpWithPassword({ origin: server.origin, name: `Agent ${key}`, email, password: PASSWORD });
  await db.user.update({
    where: { email },
    data: { role: "AGENT", agentStatus: "APPROVED", agency },
  });
  const user = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) throw new Error(`missing agent ${key}`);
  userIds[key] = user.id;
  const { setConsent } = await import("@/features/consent");
  await setConsent(user.id, "AI_MEMORY", true, "2026-12-20", "flow-test-setup");

  const signIn = await fetch(`${server.origin}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: process.env.BETTER_AUTH_URL || "http://localhost:3000", "X-Forwarded-For": testClientIp() },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  if (!signIn.ok) throw new Error(`sign-in failed for ${key}: ${signIn.status}`);
  const setCookie = signIn.headers.getSetCookie?.() ?? [];
  const session = setCookie.find((cookie) => cookie.startsWith("better-auth.session_token="));
  if (!session) throw new Error(`no session cookie for ${key}`);
  cookies[key] = session.split(";")[0];
}

beforeAll(async () => {
  server = await connectLocalApp();
  await createAgent("a1", AGENCY_A);
  await createAgent("a2", AGENCY_A);
  await createAgent("b1", AGENCY_B);
}, 240_000);

afterAll(async () => {
  const ids = Object.values(userIds).filter(Boolean);
  if (ids.length) {
    await db.aiMemoryEvent.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { scopeId: { in: ids } }, { scopeId: { in: [AGENCY_A, AGENCY_B] } }] } });
    await db.aiMemory.deleteMany({ where: { OR: [{ scopeId: { in: ids } }, { scopeId: { in: [AGENCY_A, AGENCY_B] } }] } });
    await db.session.deleteMany({ where: { userId: { in: ids } } });
    await db.account.deleteMany({ where: { userId: { in: ids } } });
    await db.aiDataConsent.deleteMany({ where: { userId: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
  }
    await db.$disconnect();
});

async function writeMemory(key: keyof typeof EMAILS, namespace: string, memoryKey: string, value: string) {
  const response = await fetch(`${server.origin}/api/account/memory`, {
    method: "POST",
    headers: { Cookie: cookies[key], "Content-Type": "application/json" },
    body: JSON.stringify({ namespace, key: memoryKey, value, category: "fact" }),
  });
  expect(response.status).toBe(201);
}

async function readKeys(key: keyof typeof EMAILS): Promise<string[]> {
  const response = await fetch(`${server.origin}/api/account/memory`, { headers: { Cookie: cookies[key] } });
  expect(response.status).toBe(200);
  const body = await response.json() as { memories?: Array<{ key?: string }> };
  return (body.memories ?? []).map((row) => row.key ?? "");
}

describe("agent and agency memory isolation", () => {
  test("same-agency agents share agency memory but not private agent memory", async () => {
    await writeMemory("a1", "AGENCY_WORK", agencyKey, "shared note");
    await writeMemory("a1", "AGENT_WORK", privateKey, "private note");

    const a2Keys = await readKeys("a2");
    expect(a2Keys).toContain(agencyKey);
    expect(a2Keys).not.toContain(privateKey);
  });

  test("agents in another agency cannot read the first agency memory", async () => {
    const bKeys = await readKeys("b1");
    expect(bKeys).not.toContain(agencyKey);
    expect(bKeys).not.toContain(privateKey);
  });
});
