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

beforeAll(async () => {
  if (!CRON_SECRET_VALUE) throw new Error("CRON_SECRET is required for job-registry integration tests");
  server = await connectLocalApp();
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
