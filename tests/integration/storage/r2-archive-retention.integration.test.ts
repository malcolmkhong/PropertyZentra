/**
 * Workflow integration test for the approved CHAT_ARCHIVE_RETENTION job.
 * Real Neon rows, real R2 objects, real encryption secret, approved job registry.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { JOB_HANDLERS, ensureApprovedRecurringJobs } from "@/features/jobs";
import { runChatArchiveRetention } from "@/features/archive/retention";
import { r2Config } from "@/lib/automation/cloud-retention";
import { deleteR2Object } from "@/lib/storage/r2";

const STAMP = Date.now();
const OLD_DATE = new Date(Date.now() - 100 * 24 * 60 * 60 * 1000);
const SESSION_AGENT = `retention-agent-${STAMP}`;
const SESSION_MEMBER = `retention-member-${STAMP}`;
const SESSION_RECENT = `retention-recent-${STAMP}`;
const SESSION_FAIL = `retention-fail-${STAMP}`;
const SESSION_IDS = [SESSION_AGENT, SESSION_MEMBER, SESSION_RECENT, SESSION_FAIL];
const RECURRING_SCOPE = `CHAT_ARCHIVE_RETENTION:2030-01-01`;

let userId = "";
const objectKeys = new Set<string>();

async function createSession(id: string, assistant: string, lastMessageAt: Date, content: string) {
  await db.chatSession.create({
    data: {
      id,
      userId,
      assistant,
      title: `Retention ${id}`,
      lastMessageAt,
      messages: { create: [{ role: "USER", content }] },
    },
  });
  await db.aiChatSummary.create({
    data: { chatSessionId: id, summary: `Summary ${id}`, tokenEstimate: 12 },
  });
}

beforeAll(async () => {
  const config = r2Config();
  if (!config || !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY) {
    throw new Error("R2 archive credentials are required for the workflow test");
  }
  if ((process.env.PROVIDER_KEY_ENCRYPTION_SECRET ?? "").trim().length < 16) {
    throw new Error("PROVIDER_KEY_ENCRYPTION_SECRET must be at least 16 characters");
  }
  const user = await db.user.findFirst({ where: { role: { in: ["AGENT", "ADMIN"] } }, select: { id: true } });
  if (!user) throw new Error("An agent/admin test user is required");
  userId = user.id;
  await createSession(SESSION_AGENT, "AGENT", OLD_DATE, "Old agent retention message.");
  await createSession(SESSION_MEMBER, "MEMBER", OLD_DATE, "Old member retention message.");
  await createSession(SESSION_RECENT, "AGENT", new Date(), "Recent session must stay.");
}, 240_000);

afterAll(async () => {
  for (const key of objectKeys) await deleteR2Object(key).catch(() => undefined);
  await db.chatArchive.deleteMany({ where: { sessionId: { in: SESSION_IDS } } });
  await db.aiChatSummary.deleteMany({ where: { chatSessionId: { in: SESSION_IDS } } });
  await db.chatMessage.deleteMany({ where: { sessionId: { in: SESSION_IDS } } });
  await db.chatSession.deleteMany({ where: { id: { in: SESSION_IDS } } });
  await db.aiJobLedger.deleteMany({
    where: {
      scope: {
        in: [
          RECURRING_SCOPE,
          RECURRING_SCOPE.replace("CHAT_ARCHIVE_RETENTION", "DATA_GOVERNANCE_RETENTION"),
        ],
      },
    },
  });
  await db.systemLog.deleteMany({
    where: { source: "archive-retention", message: { contains: STAMP.toString() } },
  });
  await db.$disconnect();
});

describe("CHAT_ARCHIVE_RETENTION workflow", () => {
  test("handler is registered under the approved job key", () => {
    expect(typeof JOB_HANDLERS.CHAT_ARCHIVE_RETENTION).toBe("function");
  });

  test("enqueues one idempotent ledger row per approved job per Malaysia day", async () => {
    const now = new Date("2030-01-01T00:00:00+08:00");
    const first = await ensureApprovedRecurringJobs(now);
    expect(first).toContain("CHAT_ARCHIVE_RETENTION");
    const second = await ensureApprovedRecurringJobs(now);
    expect(second).not.toContain("CHAT_ARCHIVE_RETENTION");
    const rows = await db.aiJobLedger.findMany({ where: { jobKey: "CHAT_ARCHIVE_RETENTION", scope: RECURRING_SCOPE } });
    expect(rows.length).toBe(1);
    expect(rows[0]?.status).toBe("PENDING");
  });

  test("archives both roles, verifies and deletes old source rows only", async () => {
    const result = await runChatArchiveRetention({ batchSize: 200 });
    expect(result.purged).toBeGreaterThanOrEqual(2);
    expect(await db.chatSession.findUnique({ where: { id: SESSION_RECENT } })).toBeTruthy();

    for (const [id, role] of [[SESSION_AGENT, "AGENT"], [SESSION_MEMBER, "INVESTOR"]] as const) {
      expect(await db.chatSession.findUnique({ where: { id } })).toBeNull();
      expect(await db.chatMessage.count({ where: { sessionId: id } })).toBe(0);
      expect(await db.aiChatSummary.count({ where: { chatSessionId: id } })).toBe(0);
      const archive = await db.chatArchive.findFirst({ where: { sessionId: id, status: "ACTIVE" } });
      expect(archive?.role).toBe(role);
      expect(archive?.checksum).toMatch(/^[a-f0-9]{64}$/);
      if (archive) objectKeys.add(archive.objectKey);
    }
  }, 120_000);

  test("second run is idempotent and deletes no remaining source rows", async () => {
    const result = await runChatArchiveRetention({ batchSize: 200 });
    expect(result.purged).toBe(0);
    expect(await db.chatSession.findUnique({ where: { id: SESSION_RECENT } })).toBeTruthy();
  }, 120_000);

  test("archive failure keeps source rows and later retry purges them", async () => {
    await createSession(SESSION_FAIL, "AGENT", OLD_DATE, "Failure preservation message.");
    const savedSecret = process.env.R2_SECRET_ACCESS_KEY;
    delete process.env.R2_SECRET_ACCESS_KEY;
    let failed = false;
    try {
      await runChatArchiveRetention({ batchSize: 200 });
    } catch {
      failed = true;
    } finally {
      process.env.R2_SECRET_ACCESS_KEY = savedSecret;
    }
    expect(failed).toBe(true);
    expect(await db.chatSession.findUnique({ where: { id: SESSION_FAIL } })).toBeTruthy();
    expect(await db.chatMessage.count({ where: { sessionId: SESSION_FAIL } })).toBe(1);

    const result = await runChatArchiveRetention({ batchSize: 200 });
    expect(result.purged).toBe(1);
    expect(await db.chatSession.findUnique({ where: { id: SESSION_FAIL } })).toBeNull();
    const archive = await db.chatArchive.findFirst({ where: { sessionId: SESSION_FAIL, status: "ACTIVE" } });
    expect(archive?.role).toBe("AGENT");
    if (archive) objectKeys.add(archive.objectKey);
  }, 120_000);
});
