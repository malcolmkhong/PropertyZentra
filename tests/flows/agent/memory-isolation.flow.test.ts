/**
 * Workflow integration tests for membership-based agent and agency memory.
 * Real Next.js server, real Better Auth cookies, real Neon memory/agency rows.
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
const agencyIds: Record<"A" | "B", string> = { A: "", B: "" };
const agencyKey = `shared agency note ${STAMP}`;
const privateKey = `private agent note ${STAMP}`;
const memberKey = `member note ${STAMP}`;
let agencyDraftId = "";

type MemoryListBody = {
  memories?: Array<{ id?: string; key?: string; status?: string; namespace?: string; scopeType?: string; scopeId?: string }>;
  scopes?: Array<{ namespace?: string; scopeType?: string }>;
  agency?: { agencyId?: string; agencyName?: string; sharingEnabled?: boolean; canShareMemory?: boolean } | null;
};

async function createAgent(key: keyof typeof EMAILS, agencyName: string, canShareMemory: boolean) {
  const email = EMAILS[key];
  const agencySlot = agencyName === AGENCY_A ? "A" : "B";
  await signUpWithPassword({ origin: server.origin, name: `Agent ${key}`, email, password: PASSWORD });
  await db.user.update({
    where: { email },
    data: { role: "AGENT", agentStatus: "APPROVED", agency: agencyName },
  });
  const user = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) throw new Error(`missing agent ${key}`);
  userIds[key] = user.id;
  const agency = await db.agency.upsert({
    where: { name: agencyName },
    create: { name: agencyName, memorySharingEnabled: true },
    update: { memorySharingEnabled: true },
    select: { id: true },
  });
  agencyIds[agencySlot] = agency.id;
  await db.agencyMembership.create({
    data: { agencyId: agency.id, userId: user.id, role: "MEMBER", canShareMemory },
  });
  const { setConsent } = await import("@/features/consent");
  await setConsent(user.id, "AI_MEMORY", true, "2026-12-25", "flow-test-setup");

  const signIn = await fetch(`${server.origin}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: process.env.BETTER_AUTH_URL || "http://localhost:3000", "X-Forwarded-For": testClientIp() },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  if (!signIn.ok) throw new Error(`sign-in failed for ${key}: ${signIn.status}`);
  const setCookie = signIn.headers.getSetCookie?.() ?? [];
  const session = setCookie.find((cookie) => cookie.startsWith("better-auth.session_token"));
  if (!session) throw new Error(`no session cookie for ${key}`);
  cookies[key] = session.split(";")[0];
}

beforeAll(async () => {
  server = await connectLocalApp();
  await createAgent("a1", AGENCY_A, true);
  await createAgent("a2", AGENCY_A, false);
  await createAgent("b1", AGENCY_B, true);
}, 240_000);

afterAll(async () => {
  const ids = Object.values(userIds).filter(Boolean);
  const agencies = Object.values(agencyIds).filter(Boolean);
  const scopeIds = [...ids, ...agencies];
  if (scopeIds.length) {
    await db.aiMemoryEvent.deleteMany({ where: { OR: [{ actorId: { in: ids } }, { scopeId: { in: scopeIds } }] } });
    await db.aiMemory.deleteMany({ where: { OR: [{ scopeId: { in: ids } }, { scopeId: { in: agencies } }] } });
    await db.agencyMemoryAudit.deleteMany({ where: { OR: [{ userId: { in: ids } }, { agencyId: { in: agencies } }] } });
  }
  if (agencies.length) await db.agency.deleteMany({ where: { id: { in: agencies } } });
  if (ids.length) {
    await db.session.deleteMany({ where: { userId: { in: ids } } });
    await db.account.deleteMany({ where: { userId: { in: ids } } });
    await db.aiDataConsent.deleteMany({ where: { userId: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
  }
  await db.$disconnect();
});

async function postMemory(key: keyof typeof EMAILS, namespace: string, memoryKey: string, value: string) {
  const response = await fetch(`${server.origin}/api/account/memory`, {
    method: "POST",
    headers: { Cookie: cookies[key], "Content-Type": "application/json" },
    body: JSON.stringify({ namespace, key: memoryKey, value, category: "fact" }),
  });
  const body = await response.json() as { memory?: { id?: string; status?: string }; code?: string; error?: string };
  return { status: response.status, body };
}

async function readList(key: keyof typeof EMAILS): Promise<MemoryListBody> {
  const response = await fetch(`${server.origin}/api/account/memory`, { headers: { Cookie: cookies[key] } });
  expect(response.status).toBe(200);
  return await response.json() as MemoryListBody;
}

async function readKeys(key: keyof typeof EMAILS): Promise<string[]> {
  return ((await readList(key)).memories ?? []).map((row) => row.key ?? "");
}

describe("membership-based agent and agency memory isolation", () => {
  test("agency writes require explicit permission and enter as audited proposals", async () => {
    const denied = await postMemory("a2", "AGENCY_WORK", agencyKey, "shared note");
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe("AGENCY_SHARING_PERMISSION_REQUIRED");

    const proposed = await postMemory("a1", "AGENCY_WORK", agencyKey, "shared note");
    expect(proposed.status).toBe(201);
    expect(proposed.body.memory?.status).toBe("draft");
    agencyDraftId = proposed.body.memory?.id ?? "";
    expect(agencyDraftId).toBeTruthy();
    const proposedAudit = await db.agencyMemoryAudit.findFirst({
      where: { agencyId: agencyIds.A, userId: userIds.a1, action: "proposed", key: agencyKey },
    });
    expect(proposedAudit).toBeTruthy();

    const privateWrite = await postMemory("a1", "AGENT_WORK", privateKey, "private note");
    expect(privateWrite.status).toBe(201);
    expect(privateWrite.body.memory?.status).toBe("active");
  });

  test("same-agency agents share confirmed agency memory but never private agent memory", async () => {
    const confirm = await fetch(`${server.origin}/api/account/memory/${agencyDraftId}`, {
      method: "PATCH",
      headers: { Cookie: cookies.a1, "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: true }),
    });
    expect(confirm.status).toBe(200);
    const confirmedAudit = await db.agencyMemoryAudit.findFirst({
      where: { agencyId: agencyIds.A, userId: userIds.a1, action: "confirmed", key: agencyKey, memoryId: agencyDraftId },
    });
    expect(confirmedAudit).toBeTruthy();

    const a2 = await readList("a2");
    const a2Keys = (a2.memories ?? []).map((row) => row.key ?? "");
    expect(a2Keys).toContain(agencyKey);
    expect(a2Keys).not.toContain(privateKey);
    expect(a2.scopes?.some((scope) => scope.namespace === "AGENCY_WORK")).toBe(true);
    expect(a2.agency).toMatchObject({ agencyId: agencyIds.A, sharingEnabled: true, canShareMemory: false });
  });

  test("agents in another agency cannot read agency memory even when free-text agency matches", async () => {
    await db.user.update({ where: { id: userIds.b1 }, data: { agency: AGENCY_A } });
    const bKeys = await readKeys("b1");
    expect(bKeys).not.toContain(agencyKey);
    expect(bKeys).not.toContain(privateKey);

    const { resolveMemoryCaller, readMemory } = await import("@/features/memory");
    const { resolveChatMemoryScopes } = await import("@/lib/ai/chat-memory-context");
    const caller = await resolveMemoryCaller({ id: userIds.b1, role: "AGENT" });
    const scopes = resolveChatMemoryScopes({ assistant: "AGENT", account: caller, sessionId: "other-agency" })!;
    expect(scopes.read.map((scope) => scope.scopeId)).toEqual([userIds.b1, agencyIds.B]);
    const otherAgencyFacts = await readMemory(scopes.read[1]);
    expect(otherAgencyFacts.some((fact) => fact.key === agencyKey)).toBe(false);
  });

  test("same human with member and agent roles never merges memory", async () => {
    const memberWrite = await postMemory("a1", "MEMBER_HOME_SEARCH", memberKey, "member preference");
    expect(memberWrite.status).toBe(201);
    expect(memberWrite.body.memory?.status).toBe("active");

    const { resolveMemoryCaller, readMemory, retrieveMemory } = await import("@/features/memory");
    const { resolveChatMemoryScopes } = await import("@/lib/ai/chat-memory-context");
    const caller = await resolveMemoryCaller({ id: userIds.a1, role: "AGENT" });
    const agentScopes = resolveChatMemoryScopes({ assistant: "AGENT", account: caller, sessionId: "same-human-agent" })!;
    const memberScopes = resolveChatMemoryScopes({ assistant: "MEMBER", account: caller, sessionId: "same-human-member" })!;

    expect(agentScopes.write).toMatchObject({ scopeType: "AGENT", scopeId: userIds.a1, namespace: "AGENT_WORK" });
    expect(agentScopes.read.map((scope) => scope.namespace)).toEqual(["AGENT_WORK", "AGENCY_WORK"]);
    expect(memberScopes.write).toMatchObject({ scopeType: "MEMBER", scopeId: userIds.a1, namespace: "MEMBER_HOME_SEARCH" });
    expect(memberScopes.read.map((scope) => scope.namespace)).toEqual(["MEMBER_HOME_SEARCH"]);

    const agentFacts = await readMemory(agentScopes.write);
    expect(agentFacts.some((fact) => fact.key === privateKey)).toBe(true);
    expect(agentFacts.some((fact) => fact.key === memberKey)).toBe(false);

    const memberFacts = await readMemory(memberScopes.write);
    expect(memberFacts.some((fact) => fact.key === memberKey)).toBe(true);
    expect(memberFacts.some((fact) => fact.key === privateKey)).toBe(false);
    expect(memberFacts.some((fact) => fact.key === agencyKey)).toBe(false);

    const memberRetrieval = await retrieveMemory({ scopes: memberScopes.read, query: "shared agency note" });
    expect(memberRetrieval.items.some((item) => item.fact.key === agencyKey)).toBe(false);
  });
});
