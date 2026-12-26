/**
 * Workflow integration tests for the cron job runner.
 * Real Next.js server, real CRON bearer auth, real Neon AiJobLedger rows.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { anonymousFetch, connectLocalApp, type LocalApp } from "../../support/app-client";

const CRON_SECRET_VALUE = (process.env.CRON_SECRET ?? "").trim();
const JOB_KEY = `WORKFLOW_UNKNOWN_${Date.now()}`;
const SCOPE = `workflow-${JOB_KEY}`;

let server: LocalApp;
let jobId = "";
let previousPipelineStatus: string | null = null;

beforeAll(async () => {
  if (!CRON_SECRET_VALUE) throw new Error("CRON_SECRET is required for job-registry integration tests");
  server = await connectLocalApp();
  const statusRow = await db.setting.findUnique({ where: { key: "pipelineStatus" }, select: { value: true } });
  previousPipelineStatus = statusRow?.value ?? null;
  const created = await db.aiJobLedger.create({
    data: {
      jobKey: JOB_KEY,
      scope: SCOPE,
      status: "PENDING",
      runAfter: new Date(Date.now() - 60_000),
    },
  });
  jobId = created.id;
}, 240_000);

afterAll(async () => {
  if (jobId) await db.aiJobLedger.delete({ where: { id: jobId } }).catch(() => undefined);
  if (previousPipelineStatus === null) await db.setting.deleteMany({ where: { key: "pipelineStatus" } }).catch(() => undefined);
  else await db.setting.update({ where: { key: "pipelineStatus" }, data: { value: previousPipelineStatus } }).catch(() => undefined);
  await db.$disconnect();
});

describe("cron job runner", () => {
  test("anonymous cron calls are refused", async () => {
    const response = await anonymousFetch()(`${server.origin}/api/jobs/tick`, { method: "POST" });
    expect(response.status).toBe(401);
  });

  test("a wrong bearer token is refused", async () => {
    const response = await fetch(`${server.origin}/api/jobs/tick`, {
      method: "POST",
      headers: { Authorization: "Bearer wrong-token" },
    });
    expect(response.status).toBe(401);
  });

  test("an authenticated tick dead-letters an unapproved job key", async () => {
    const response = await fetch(`${server.origin}/api/jobs/tick`, {
      method: "POST",
      headers: { Authorization: `Bearer ${CRON_SECRET_VALUE}` },
    });
    expect(response.status).toBe(200);
    const body = await response.json() as { ok?: boolean; deadLettered?: number; notes?: string[] };
    expect(body.ok).toBe(true);
    expect(body.notes?.some((note) => note.includes(JOB_KEY))).toBe(true);

    const row = await db.aiJobLedger.findUnique({ where: { id: jobId } });
    expect(row?.status).toBe("DEAD_LETTER");
    expect(row?.attempts).toBe(1);
    expect(row?.error).toContain("No approved handler");
  });

  test("a scheduler tick with the Worker switch OFF is skipped before scheduler work", async () => {
    const response = await fetch(`${server.origin}/api/jobs/tick?run=scheduler`, {
      method: "POST",
      headers: { Authorization: `Bearer ${CRON_SECRET_VALUE}`, "X-Scheduler-Enabled": "false" },
    });
    expect(response.status).toBe(200);
    const body = await response.json() as { ok?: boolean; skipped?: boolean; reason?: string; scheduler?: unknown };
    expect(body.ok).toBe(true);
    expect(body.skipped).toBe(true);
    expect(body.reason).toContain("SCHEDULER_TICK_ENABLED=false");
    expect(body.scheduler).toBeUndefined();

    const status = await db.setting.findUnique({ where: { key: "pipelineStatus" }, select: { value: true } });
    const parsed = JSON.parse(status?.value ?? "{}") as Record<string, { status?: string; enabled?: boolean }>;
    expect(parsed["scheduler:worker"]?.status).toBe("disabled");
    expect(parsed["scheduler:worker"]?.enabled).toBe(false);

    const { collectSystemStatus } = await import("@/lib/core/pipeline-status");
    const report = await collectSystemStatus();
    const byId = new Map(report.components.map((item) => [item.id, item]));
    expect(byId.get("scheduler:worker")?.status).toBe("disabled");
    expect(byId.has("ai:provider")).toBe(true);
    expect(byId.has("storage:r2")).toBe(true);
    expect(byId.has("payments:stripe")).toBe(true);
    expect(byId.has("jobs:retention")).toBe(true);
    expect(byId.has("workflows")).toBe(true);
    expect(byId.get("integration:turnstile")?.status).toBe("disabled");
  });

  test("a daily tick with the Worker switch header does not overwrite scheduler state", async () => {
    const { recordComponentStatus } = await import("@/lib/core/validation");
    await recordComponentStatus({
      id: "scheduler:worker", area: "Automation", label: "Scheduler switch", stage: "config",
      enabled: true, status: "ok", message: "Scheduler ready for test.",
    });
    const response = await fetch(`${server.origin}/api/jobs/tick`, {
      method: "POST",
      headers: { Authorization: `Bearer ${CRON_SECRET_VALUE}`, "X-Scheduler-Enabled": "false" },
    });
    expect(response.status).toBe(200);
    const status = await db.setting.findUnique({ where: { key: "pipelineStatus" }, select: { value: true } });
    const parsed = JSON.parse(status?.value ?? "{}") as Record<string, { status?: string; enabled?: boolean }>;
    expect(parsed["scheduler:worker"]?.status).toBe("ok");
    expect(parsed["scheduler:worker"]?.enabled).toBe(true);
  });

  test("a second tick does not rerun the dead-lettered job", async () => {
    const before = await db.aiJobLedger.findUnique({ where: { id: jobId } });
    const response = await fetch(`${server.origin}/api/jobs/tick`, {
      method: "POST",
      headers: { Authorization: `Bearer ${CRON_SECRET_VALUE}` },
    });
    expect(response.status).toBe(200);
    const after = await db.aiJobLedger.findUnique({ where: { id: jobId } });
    expect(after?.status).toBe("DEAD_LETTER");
    expect(after?.attempts).toBe(before?.attempts);
    expect(after?.updatedAt.getTime()).toBe(before?.updatedAt.getTime());
  });
});
