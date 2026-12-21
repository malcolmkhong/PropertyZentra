/**
 * [INPUT]: depends on real Neon governance tables, Setting retention cutoffs, AiJobLedger, and the approved job registry
 * [OUTPUT]: proves DATA_GOVERNANCE_RETENTION deletes only old deleted/expired rows, honours settings, is idempotent, and enqueues at 03:30 Malaysia
 * [POS]: workflow integration test for the owner-approved daily governance retention job
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { afterAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { JOB_HANDLERS, ensureApprovedRecurringJobs } from "@/features/jobs";
import type { JobRecord } from "@/features/jobs";

const MARK = `retention-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const TEST_STARTED_AT = new Date();
const DAY_MS = 24 * 60 * 60 * 1000;
const RECURRING_DAY = "2031-02-03";
const RECURRING_SCOPES = [
  `CHAT_ARCHIVE_RETENTION:${RECURRING_DAY}`,
  `DATA_GOVERNANCE_RETENTION:${RECURRING_DAY}`,
];

const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);

function fakeJob(): JobRecord {
  const now = new Date();
  return {
    id: `test-${MARK}`,
    jobKey: "DATA_GOVERNANCE_RETENTION",
    scope: null,
    status: "RUNNING",
    attempts: 0,
    payload: null,
    error: null,
    runAfter: now,
    createdAt: now,
    updatedAt: now,
  };
}

afterAll(async () => {
  await db.aiMemory.deleteMany({ where: { scopeId: MARK } }).catch(() => undefined);
  await db.aiMemoryEvent.deleteMany({ where: { scopeId: MARK } }).catch(() => undefined);
  await db.kbChange.deleteMany({ where: { documentId: MARK } }).catch(() => undefined);
  await db.aiUsageLog.deleteMany({ where: { providerId: MARK } }).catch(() => undefined);
  await db.aiDataConsent.deleteMany({ where: { userId: { startsWith: MARK } } }).catch(() => undefined);
  await db.systemLog.deleteMany({
    where: {
      OR: [
        { message: { contains: MARK } },
        { source: "data-retention", createdAt: { gte: TEST_STARTED_AT } },
      ],
    },
  }).catch(() => undefined);
  await db.aiJobLedger.deleteMany({ where: { scope: { in: RECURRING_SCOPES } } }).catch(() => undefined);
  await db.$disconnect();
});

describe("DATA_GOVERNANCE_RETENTION workflow", () => {
  test("handler is registered under the approved job key", () => {
    expect(typeof JOB_HANDLERS.DATA_GOVERNANCE_RETENTION).toBe("function");
  });

  test("enqueues one idempotent ledger row per Malaysia day with 03:30 run time", async () => {
    const now = new Date(`${RECURRING_DAY}T03:00:00+08:00`);
    const first = await ensureApprovedRecurringJobs(now);
    expect(first).toContain("DATA_GOVERNANCE_RETENTION");
    const row = await db.aiJobLedger.findFirst({
      where: { jobKey: "DATA_GOVERNANCE_RETENTION", scope: `DATA_GOVERNANCE_RETENTION:${RECURRING_DAY}` },
    });
    expect(row?.status).toBe("PENDING");
    expect(row?.runAfter.toISOString()).toBe(new Date(`${RECURRING_DAY}T03:30:00+08:00`).toISOString());
    const second = await ensureApprovedRecurringJobs(now);
    expect(second).not.toContain("DATA_GOVERNANCE_RETENTION");
  });

  test("deletes only old deleted/expired governance rows and stays idempotent", async () => {
    const oldDeleted = await db.aiMemory.create({
      data: { scopeType: "MEMBER", scopeId: MARK, assistant: "MEMBER", namespace: "MEMBER_HOME_SEARCH", key: "old.deleted", value: JSON.stringify("old"), status: "deleted" },
    });
    await db.$executeRaw`UPDATE "AiMemory" SET "updatedAt" = ${daysAgo(120)} WHERE "id" = ${oldDeleted.id}`;
    const oldDeletedWithDeletedAt = await db.aiMemory.create({
      data: { scopeType: "MEMBER", scopeId: MARK, assistant: "MEMBER", namespace: "MEMBER_HOME_SEARCH", key: "old.deleted.at", value: JSON.stringify("old"), status: "deleted", deletedAt: daysAgo(120) },
    });
    const recentDeleted = await db.aiMemory.create({
      data: { scopeType: "MEMBER", scopeId: MARK, assistant: "MEMBER", namespace: "MEMBER_HOME_SEARCH", key: "recent.deleted", value: JSON.stringify("recent"), status: "deleted" },
    });
    const oldExpired = await db.aiMemory.create({
      data: { scopeType: "MEMBER", scopeId: MARK, assistant: "MEMBER", namespace: "MEMBER_HOME_SEARCH", key: "old.expired", value: JSON.stringify("old"), status: "expired", expiresAt: daysAgo(40) },
    });
    const recentExpired = await db.aiMemory.create({
      data: { scopeType: "MEMBER", scopeId: MARK, assistant: "MEMBER", namespace: "MEMBER_HOME_SEARCH", key: "recent.expired", value: JSON.stringify("recent"), status: "expired", expiresAt: daysAgo(2) },
    });
    const activeStale = await db.aiMemory.create({
      data: { scopeType: "MEMBER", scopeId: MARK, assistant: "MEMBER", namespace: "MEMBER_HOME_SEARCH", key: "active.stale", value: JSON.stringify("stale"), status: "active", expiresAt: daysAgo(500) },
    });
    const activeJustExpired = await db.aiMemory.create({
      data: { scopeType: "MEMBER", scopeId: MARK, assistant: "MEMBER", namespace: "MEMBER_HOME_SEARCH", key: "active.just.expired", value: JSON.stringify("just expired"), status: "active", expiresAt: daysAgo(5) },
    });
    const activeLive = await db.aiMemory.create({
      data: { scopeType: "MEMBER", scopeId: MARK, assistant: "MEMBER", namespace: "MEMBER_HOME_SEARCH", key: "active.live", value: JSON.stringify("live"), status: "active", expiresAt: new Date(Date.now() + 30 * DAY_MS) },
    });

    const oldEvent = await db.aiMemoryEvent.create({
      data: { scopeType: "MEMBER", scopeId: MARK, namespace: "MEMBER_HOME_SEARCH", key: "old.event", action: "edited", actorType: "USER", actorId: "test", createdAt: daysAgo(400) },
    });
    const recentEvent = await db.aiMemoryEvent.create({
      data: { scopeType: "MEMBER", scopeId: MARK, namespace: "MEMBER_HOME_SEARCH", key: "recent.event", action: "edited", actorType: "USER", actorId: "test", createdAt: new Date() },
    });
    const oldRevision = await db.aiMemoryRevision.create({
      data: { memoryId: activeLive.id, revision: 1, action: "created", status: "active", key: "active.live", value: JSON.stringify("live"), category: "fact", confidence: 0.8, sourceType: "user_explicit", createdAt: daysAgo(400) },
    });
    const recentRevision = await db.aiMemoryRevision.create({
      data: { memoryId: activeLive.id, revision: 2, action: "edited", status: "active", key: "active.live", value: JSON.stringify("live"), category: "fact", confidence: 0.8, sourceType: "user_explicit", createdAt: new Date() },
    });
    const oldKb = await db.kbChange.create({ data: { documentId: MARK, action: "edited", actorId: "test", createdAt: daysAgo(400) } });
    const recentKb = await db.kbChange.create({ data: { documentId: MARK, action: "edited", actorId: "test", createdAt: new Date() } });
    const oldAudit = await db.systemLog.create({ data: { level: "AUDIT", source: "retention-test", action: "retention_test", message: `${MARK} old audit`, createdAt: daysAgo(400) } });
    const recentAudit = await db.systemLog.create({ data: { level: "AUDIT", source: "retention-test", action: "retention_test", message: `${MARK} recent audit`, createdAt: new Date() } });
    const oldInfo = await db.systemLog.create({ data: { level: "INFO", source: "retention-test", action: "retention_test", message: `${MARK} old info`, createdAt: daysAgo(400) } });
    const oldUsage = await db.aiUsageLog.create({
      data: { providerId: MARK, providerLabel: "Retention Test", flavor: "openai", model: "retention-test", operation: "test", status: "SUCCESS", createdAt: daysAgo(400) },
    });
    const recentUsage = await db.aiUsageLog.create({
      data: { providerId: MARK, providerLabel: "Retention Test", flavor: "openai", model: "retention-test", operation: "test", status: "SUCCESS", createdAt: new Date() },
    });
    const oldWithdrawn = await db.aiDataConsent.create({
      data: { userId: `${MARK}-w-old`, consentType: "AI_MEMORY", status: "WITHDRAWN", policyVersion: "test", source: "test", grantedAt: daysAgo(500), withdrawnAt: daysAgo(400) },
    });
    const recentWithdrawn = await db.aiDataConsent.create({
      data: { userId: `${MARK}-w-recent`, consentType: "AI_MEMORY", status: "WITHDRAWN", policyVersion: "test", source: "test", grantedAt: daysAgo(10), withdrawnAt: daysAgo(2) },
    });
    const activeConsent = await db.aiDataConsent.create({
      data: { userId: `${MARK}-active`, consentType: "AI_MEMORY", status: "ACTIVE", policyVersion: "test", source: "test", grantedAt: daysAgo(500) },
    });
    const oldExpiredConsent = await db.aiDataConsent.create({
      data: { userId: `${MARK}-e-old`, consentType: "AI_MEMORY", status: "EXPIRED", policyVersion: "test", source: "test", grantedAt: daysAgo(500), expiresAt: daysAgo(400) },
    });

    const handler = JOB_HANDLERS.DATA_GOVERNANCE_RETENTION;
    const outcome = await handler({ job: fakeJob(), payload: { batchSize: 100, maxBatches: 10 } });
    expect(outcome?.note).toContain("Data governance retention");

    expect(await db.aiMemory.findUnique({ where: { id: oldDeleted.id } })).toBeNull();
    expect(await db.aiMemory.findUnique({ where: { id: oldDeletedWithDeletedAt.id } })).toBeNull();
    expect(await db.aiMemory.findUnique({ where: { id: oldExpired.id } })).toBeNull();
    expect(await db.aiMemory.findUnique({ where: { id: recentDeleted.id } })).toBeTruthy();
    expect(await db.aiMemory.findUnique({ where: { id: recentExpired.id } })).toBeTruthy();
    expect(await db.aiMemory.findUnique({ where: { id: activeStale.id } })).toBeNull();
    const justExpired = await db.aiMemory.findUnique({ where: { id: activeJustExpired.id } });
    expect(justExpired?.status).toBe("expired");
    expect(await db.aiMemory.findUnique({ where: { id: activeLive.id } })).toBeTruthy();
    expect(await db.aiMemoryEvent.findUnique({ where: { id: oldEvent.id } })).toBeNull();
    expect(await db.aiMemoryEvent.findUnique({ where: { id: recentEvent.id } })).toBeTruthy();
    expect(await db.aiMemoryRevision.findUnique({ where: { id: oldRevision.id } })).toBeNull();
    expect(await db.aiMemoryRevision.findUnique({ where: { id: recentRevision.id } })).toBeTruthy();
    expect(await db.kbChange.findUnique({ where: { id: oldKb.id } })).toBeNull();
    expect(await db.kbChange.findUnique({ where: { id: recentKb.id } })).toBeTruthy();
    expect(await db.systemLog.findUnique({ where: { id: oldAudit.id } })).toBeNull();
    expect(await db.systemLog.findUnique({ where: { id: recentAudit.id } })).toBeTruthy();
    expect(await db.systemLog.findUnique({ where: { id: oldInfo.id } })).toBeTruthy();
    expect(await db.aiUsageLog.findUnique({ where: { id: oldUsage.id } })).toBeNull();
    expect(await db.aiUsageLog.findUnique({ where: { id: recentUsage.id } })).toBeTruthy();
    expect(await db.aiDataConsent.findUnique({ where: { id: oldWithdrawn.id } })).toBeNull();
    expect(await db.aiDataConsent.findUnique({ where: { id: oldExpiredConsent.id } })).toBeNull();
    expect(await db.aiDataConsent.findUnique({ where: { id: recentWithdrawn.id } })).toBeTruthy();
    expect(await db.aiDataConsent.findUnique({ where: { id: activeConsent.id } })).toBeTruthy();

    const audit = await db.systemLog.findFirst({
      where: { source: "data-retention", action: "pruned", createdAt: { gte: TEST_STARTED_AT } },
      orderBy: { createdAt: "desc" },
    });
    expect(audit).toBeTruthy();
    expect(audit?.meta ?? "").toContain("memoryDeleted");
    expect(audit?.meta ?? "").toContain("aiMemoryRevision");
    expect(audit?.meta ?? "").toContain("markedExpired");

    const second = await handler({ job: fakeJob(), payload: { batchSize: 100, maxBatches: 10 } });
    expect(second?.note).toContain("Data governance retention");
    expect(await db.aiMemory.findUnique({ where: { id: recentDeleted.id } })).toBeTruthy();
    expect(await db.aiMemory.findUnique({ where: { id: recentExpired.id } })).toBeTruthy();
    expect(await db.aiMemory.findUnique({ where: { id: activeStale.id } })).toBeNull();
    expect((await db.aiMemory.findUnique({ where: { id: activeJustExpired.id } }))?.status).toBe("expired");
    expect(await db.aiMemory.findUnique({ where: { id: activeLive.id } })).toBeTruthy();
    expect(await db.aiDataConsent.findUnique({ where: { id: activeConsent.id } })).toBeTruthy();
  }, 60_000);

  test("job uses the settings cutoff rather than a hardcoded value", async () => {
    const key = "retentionMemoryExpiredDays";
    const previous = await db.setting.findUnique({ where: { key } });
    await db.setting.upsert({
      where: { key },
      create: { key, value: "10", group: "retention", label: "test override" },
      update: { value: "10" },
    });
    try {
      const expiredRow = await db.aiMemory.create({
        data: { scopeType: "MEMBER", scopeId: MARK, assistant: "MEMBER", namespace: "MEMBER_HOME_SEARCH", key: "settings.expired", value: JSON.stringify("settings"), status: "expired", expiresAt: daysAgo(20) },
      });
      await JOB_HANDLERS.DATA_GOVERNANCE_RETENTION({ job: fakeJob(), payload: { batchSize: 100, maxBatches: 10 } });
      expect(await db.aiMemory.findUnique({ where: { id: expiredRow.id } })).toBeNull();
    } finally {
      if (previous) {
        await db.setting.update({ where: { key }, data: { value: previous.value } });
      } else {
        await db.setting.deleteMany({ where: { key } });
      }
    }
  }, 60_000);
});
