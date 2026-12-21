/**
 * [INPUT]: depends on real Prisma database, policy kernel, executor preflight and stored-action runner
 * [OUTPUT]: proves stored AI_ACTION approvals revalidate fresh account/assistant/role/LPEPH/matrix/args state before writing
 * [POS]: real database integration test for stale-action revalidation
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { executeAiAction } from "@/lib/ai/action-runner";
import { POLICY_VERSION, actionArgsHash } from "@/lib/ai/policy";
import { ASSISTANTS_SETTING_KEY } from "@/lib/ai/assistants/types";
import { MATRIX_SETTING_KEY } from "@/lib/ai/permission-catalog";
import type { ActorRole } from "@/lib/ai/tools/executors/types";
import type { AssistantKey } from "@/lib/ai/assistants/types";

const STAMP = Date.now();
let counter = 0;
const createdUsers: string[] = [];
const createdApprovals: string[] = [];
let originalMatrix: string | null = null;
let originalAssistants: string | null = null;

async function createUser(over: { role?: ActorRole; agentStatus?: string; status?: string } = {}) {
  counter += 1;
  const user = await db.user.create({
    data: {
      email: `reval-${STAMP}-${counter}@example.test`,
      name: `Revalidation Test ${counter}`,
      role: over.role ?? "USER",
      agentStatus: over.agentStatus ?? "NONE",
      status: over.status ?? "ACTIVE",
    },
    select: { id: true },
  });
  createdUsers.push(user.id);
  return user.id;
}

async function createStoredApproval(input: {
  userId: string;
  tool: string;
  catalogId: string;
  role: ActorRole;
  assistant: AssistantKey;
  args: Record<string, unknown>;
  hashArgs?: Record<string, unknown>;
}) {
  const id = `reval-approval-${STAMP}-${++counter}`;
  const payload = {
    tool: input.tool,
    catalogId: input.catalogId,
    args: input.args,
    sessionId: null,
    userId: input.userId,
    role: input.role,
    userName: "Revalidation Test",
    assistant: input.assistant,
    argsHash: actionArgsHash(input.tool, input.hashArgs ?? input.args),
    policyVersion: POLICY_VERSION,
  };
  await db.approval.create({
    data: {
      id,
      type: "AI_ACTION",
      refId: input.tool,
      title: "Update my profile",
      payload: JSON.stringify(payload),
      submittedBy: input.userId,
      source: "AI_AGENT",
      status: "APPROVED",
    },
  });
  createdApprovals.push(id);
  return id;
}

async function revalidationAuditExists(approvalId: string): Promise<boolean> {
  const row = await db.systemLog.findFirst({ where: { action: "action_revalidation_failed", meta: { contains: approvalId } } });
  return Boolean(row);
}

beforeAll(async () => {
  const [matrix, assistants] = await Promise.all([
    db.setting.findUnique({ where: { key: MATRIX_SETTING_KEY }, select: { value: true } }),
    db.setting.findUnique({ where: { key: ASSISTANTS_SETTING_KEY }, select: { value: true } }),
  ]);
  originalMatrix = matrix?.value ?? null;
  originalAssistants = assistants?.value ?? null;
  await db.setting.upsert({
    where: { key: MATRIX_SETTING_KEY },
    update: { value: JSON.stringify({ Z1: "ALLOWED" }) },
    create: { key: MATRIX_SETTING_KEY, value: JSON.stringify({ Z1: "ALLOWED" }), group: "ai", label: "AI permission matrix" },
  });
  // ensure the defaults exist before tests mutate the assistants row
  const { readAssistantsFile } = await import("@/lib/ai/assistants/store");
  await readAssistantsFile();
  const assistantsRow = await db.setting.findUnique({ where: { key: ASSISTANTS_SETTING_KEY }, select: { value: true } });
  originalAssistants = assistantsRow?.value ?? null;
  const parsed = JSON.parse(originalAssistants ?? "{}") as { assistants?: Record<string, { enabled?: boolean; tools?: string[] }> };
  if (parsed.assistants?.MEMBER) {
    parsed.assistants.MEMBER.enabled = true;
    if (Array.isArray(parsed.assistants.MEMBER.tools) && !parsed.assistants.MEMBER.tools.includes("profile_update")) parsed.assistants.MEMBER.tools.push("profile_update");
  }
  if (parsed.assistants?.AGENT) {
    parsed.assistants.AGENT.enabled = true;
    if (Array.isArray(parsed.assistants.AGENT.tools) && !parsed.assistants.AGENT.tools.includes("profile_update")) parsed.assistants.AGENT.tools.push("profile_update");
  }
  await db.setting.update({ where: { key: ASSISTANTS_SETTING_KEY }, data: { value: JSON.stringify(parsed) } });
  originalAssistants = JSON.stringify(parsed);
}, 60_000);

afterEach(async () => {
  await db.setting.upsert({
    where: { key: MATRIX_SETTING_KEY },
    update: { value: JSON.stringify({ Z1: "ALLOWED" }) },
    create: { key: MATRIX_SETTING_KEY, value: JSON.stringify({ Z1: "ALLOWED" }), group: "ai", label: "AI permission matrix" },
  });
  if (originalAssistants) {
    await db.setting.update({ where: { key: ASSISTANTS_SETTING_KEY }, data: { value: originalAssistants } });
  }
});

afterAll(async () => {
  if (createdApprovals.length > 0) {
    await db.systemLog.deleteMany({ where: { OR: createdApprovals.map((id) => ({ meta: { contains: id } })) } });
    await db.approval.deleteMany({ where: { id: { in: createdApprovals } } });
  }
  if (createdUsers.length > 0) {
    await db.notification.deleteMany({ where: { userId: { in: createdUsers } } });
    await db.user.deleteMany({ where: { id: { in: createdUsers } } });
  }
  if (originalMatrix === null) await db.setting.deleteMany({ where: { key: MATRIX_SETTING_KEY } });
  else await db.setting.update({ where: { key: MATRIX_SETTING_KEY }, data: { value: originalMatrix } });
  if (originalAssistants === null) await db.setting.deleteMany({ where: { key: ASSISTANTS_SETTING_KEY } });
  else await db.setting.update({ where: { key: ASSISTANTS_SETTING_KEY }, data: { value: originalAssistants } });
  await db.$disconnect();
});

describe("stale AI action revalidation", () => {
  test("executes when fresh policy, assistant, role, matrix and args hash still match", async () => {
    const userId = await createUser();
    const args = { bio: "Updated by revalidation success test" };
    const approvalId = await createStoredApproval({ userId, tool: "profile_update", catalogId: "Z1", role: "USER", assistant: "MEMBER", args });
    const outcome = await executeAiAction(approvalId, { name: "Test Member", userId, via: "confirm" });
    expect(outcome.ok).toBe(true);
    const stored = await db.user.findUnique({ where: { id: userId }, select: { bio: true } });
    expect(stored?.bio).toBe(args.bio);
  });

  test("refuses a stored request whose args no longer match the hash", async () => {
    const userId = await createUser();
    const approvalId = await createStoredApproval({
      userId,
      tool: "profile_update",
      catalogId: "Z1",
      role: "USER",
      assistant: "MEMBER",
      args: { bio: "Tampered write should not land" },
      hashArgs: { bio: "Original prepared bio" },
    });
    const outcome = await executeAiAction(approvalId, { name: "Test Member", userId, via: "confirm" });
    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? "" : outcome.error).toContain("changed after it was prepared");
    expect((await db.user.findUnique({ where: { id: userId }, select: { bio: true } }))?.bio).toBeNull();
    expect(await revalidationAuditExists(approvalId)).toBe(true);
  });

  test("refuses a stored role that no longer matches the current actor role", async () => {
    const userId = await createUser();
    const approvalId = await createStoredApproval({
      userId,
      tool: "profile_update",
      catalogId: "Z1",
      role: "ADMIN",
      assistant: "MEMBER",
      args: { bio: "Role mismatch write" },
    });
    const outcome = await executeAiAction(approvalId, { name: "Test Member", userId, via: "confirm" });
    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? "" : outcome.error).toContain("role no longer matches");
    expect((await db.user.findUnique({ where: { id: userId }, select: { bio: true } }))?.bio).toBeNull();
    expect(await revalidationAuditExists(approvalId)).toBe(true);
  });

  test("refuses after the account is suspended", async () => {
    const userId = await createUser();
    const approvalId = await createStoredApproval({
      userId,
      tool: "profile_update",
      catalogId: "Z1",
      role: "USER",
      assistant: "MEMBER",
      args: { bio: "Suspended account write" },
    });
    await db.user.update({ where: { id: userId }, data: { status: "SUSPENDED" } });
    const outcome = await executeAiAction(approvalId, { name: "Test Member", userId, via: "confirm" });
    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? "" : outcome.error).toContain("suspended");
    expect((await db.user.findUnique({ where: { id: userId }, select: { bio: true } }))?.bio).toBeNull();
    expect(await revalidationAuditExists(approvalId)).toBe(true);
  });

  test("refuses after the permission matrix changes to FORBIDDEN", async () => {
    const userId = await createUser();
    const approvalId = await createStoredApproval({
      userId,
      tool: "profile_update",
      catalogId: "Z1",
      role: "USER",
      assistant: "MEMBER",
      args: { bio: "Matrix forbidden write" },
    });
    await db.setting.update({ where: { key: MATRIX_SETTING_KEY }, data: { value: JSON.stringify({ Z1: "FORBIDDEN" }) } });
    const outcome = await executeAiAction(approvalId, { name: "Test Member", userId, via: "confirm" });
    expect(outcome.ok).toBe(false);
    expect((await db.user.findUnique({ where: { id: userId }, select: { bio: true } }))?.bio).toBeNull();
    expect(await revalidationAuditExists(approvalId)).toBe(true);
  });

  test("refuses after the assistant is switched off", async () => {
    const userId = await createUser();
    const approvalId = await createStoredApproval({
      userId,
      tool: "profile_update",
      catalogId: "Z1",
      role: "USER",
      assistant: "MEMBER",
      args: { bio: "Assistant off write" },
    });
    const file = JSON.parse(originalAssistants ?? "{}") as { assistants?: Record<string, { enabled?: boolean }> };
    if (file.assistants?.MEMBER) file.assistants.MEMBER.enabled = false;
    await db.setting.update({ where: { key: ASSISTANTS_SETTING_KEY }, data: { value: JSON.stringify(file) } });
    const outcome = await executeAiAction(approvalId, { name: "Test Member", userId, via: "confirm" });
    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? "" : outcome.error).toContain("switched off");
    expect((await db.user.findUnique({ where: { id: userId }, select: { bio: true } }))?.bio).toBeNull();
    expect(await revalidationAuditExists(approvalId)).toBe(true);
  });

  test("refuses the AGENT assistant while LPEPH verification is inactive", async () => {
    const userId = await createUser({ role: "AGENT", agentStatus: "APPROVED" });
    const approvalId = await createStoredApproval({
      userId,
      tool: "profile_update",
      catalogId: "Z1",
      role: "AGENT",
      assistant: "AGENT",
      args: { bio: "Unverified agent write" },
    });
    const outcome = await executeAiAction(approvalId, { name: "Test Agent", userId, via: "confirm" });
    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? "" : outcome.error).toContain("LPEPH");
    expect((await db.user.findUnique({ where: { id: userId }, select: { bio: true } }))?.bio).toBeNull();
    expect(await revalidationAuditExists(approvalId)).toBe(true);
  });
});
