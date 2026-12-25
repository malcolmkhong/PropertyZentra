/// <reference types="bun-types" />
import { describe, expect, test } from "bun:test";
import {
  SCHEDULER_HEARTBEAT_MINUTES,
  shouldPruneMapCaches,
  shouldStartInProcessScheduler,
  shouldWriteSchedulerHeartbeat,
} from "@/lib/automation/scheduler-gate";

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
});
