/// <reference types="bun-types" />
import { describe, expect, test } from "bun:test";
import {
  SCHEDULER_HEARTBEAT_MINUTES,
  shouldPruneMapCaches,
  shouldStartInProcessScheduler,
  shouldWriteSchedulerHeartbeat,
} from "@/lib/automation/scheduler-gate";
import {
  WORKFLOW_RUN_STALE_GRACE_MS,
  isWorkflowRunStale,
  workflowRunDeadline,
  workflowRunTimeoutMs,
} from "@/lib/automation/workflow-policy";

function utcAt(minute: number): Date {
  return new Date(Date.UTC(2026, 11, 23, 10, minute, 0));
}

describe("automation scheduler gate", () => {
  test("runs in-process only in self-hosted production", () => {
    expect(shouldStartInProcessScheduler({ NODE_ENV: "production" } as NodeJS.ProcessEnv)).toBe(true);
    expect(shouldStartInProcessScheduler({ NODE_ENV: "development" } as NodeJS.ProcessEnv)).toBe(false);
    expect(shouldStartInProcessScheduler({ NODE_ENV: "test" } as NodeJS.ProcessEnv)).toBe(false);
  });

  test("keeps every Vercel instance off the in-process timer", () => {
    expect(shouldStartInProcessScheduler({ NODE_ENV: "production", VERCEL: "1" } as NodeJS.ProcessEnv)).toBe(false);
    expect(shouldStartInProcessScheduler({ NODE_ENV: "production", VERCEL_ENV: "production" } as NodeJS.ProcessEnv)).toBe(false);
    expect(shouldStartInProcessScheduler({ NODE_ENV: "production", VERCEL_ENV: "preview" } as NodeJS.ProcessEnv)).toBe(false);
  });

  test("writes a heartbeat only on the quarter hour", () => {
    expect(SCHEDULER_HEARTBEAT_MINUTES).toBe(15);
    expect(shouldWriteSchedulerHeartbeat(utcAt(0))).toBe(true);
    expect(shouldWriteSchedulerHeartbeat(utcAt(15))).toBe(true);
    expect(shouldWriteSchedulerHeartbeat(utcAt(30))).toBe(true);
    expect(shouldWriteSchedulerHeartbeat(utcAt(14))).toBe(false);
    expect(shouldWriteSchedulerHeartbeat(utcAt(16))).toBe(false);
  });

  test("prunes map caches only on the hourly offset minute", () => {
    expect(shouldPruneMapCaches(utcAt(13))).toBe(true);
    expect(shouldPruneMapCaches(utcAt(12))).toBe(false);
    expect(shouldPruneMapCaches(utcAt(14))).toBe(false);
  });

  test("marks a workflow run stale only after its own timeout plus grace", () => {
    const startedAt = utcAt(0);
    const atTimeout = new Date(startedAt.getTime() + 10 * 60_000);
    const atGrace = new Date(atTimeout.getTime() + WORKFLOW_RUN_STALE_GRACE_MS);
    expect(isWorkflowRunStale(startedAt, atTimeout, 10)).toBe(false);
    expect(isWorkflowRunStale(startedAt, atGrace, 10)).toBe(false);
    expect(isWorkflowRunStale(startedAt, new Date(atGrace.getTime() + 1), 10)).toBe(true);
    expect(isWorkflowRunStale(startedAt, new Date(startedAt.getTime() + 30 * 60_000), 30)).toBe(false);
  });

  test("caps workflow runs by the cron route execution budget", () => {
    const startedAt = utcAt(0);
    expect(workflowRunTimeoutMs(10, 240_000)).toBe(240_000);
    expect(workflowRunTimeoutMs(1, 240_000)).toBe(60_000);
    expect(workflowRunDeadline(startedAt, 10, 240_000)).toBe(startedAt.getTime() + 240_000);
  });
});
