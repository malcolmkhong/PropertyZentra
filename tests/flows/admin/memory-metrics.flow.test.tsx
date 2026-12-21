/**
 * [INPUT]: depends on local Next server, real Better Auth admin/member users, real memory rows/events and rendered MemoryManager
 * [OUTPUT]: proves the admin memory metrics panel renders aggregate quality signals and the metrics endpoint enforces admin access
 * [POS]: real admin user-flow test for M4 memory metrics
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import "../../setup/dom";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cleanup, render, waitFor } from "@testing-library/react";
import { db } from "@/lib/core/db";
import { commitMemory, consolidateMemoryCandidates, recordMemoryFeedback, recordMemoryRetrieval, retrieveMemory } from "@/features/memory";
import type { MemoryCandidate, MemoryScope } from "@/features/memory";
import { anonymousFetch, installAppFetch, restoreAppFetch, connectLocalApp, signInWithPassword, signUpWithPassword, type LocalApp } from "../../support/app-client";
import { MemoryManager } from "@/app/(admin)/admin/data/memory/_components/memory-manager";

const PASSWORD = "workflow-admin-pass-2026";
const STAMP = Date.now().toString(36);
const ADMIN_EMAIL = `metrics-admin-${STAMP}@gmail.com`;
const MEMBER_EMAIL = `metrics-member-${STAMP}@gmail.com`;
const WAIT = { timeout: 20_000, interval: 250 };
const SCOPE_ID = `metrics-flow-${STAMP}`;
const scope: MemoryScope = { scopeType: "MEMBER", scopeId: SCOPE_ID, assistant: "MEMBER", namespace: "MEMBER_HOME_SEARCH", accessLevel: "private" };

let server: LocalApp;
let adminId = "";
let memberId = "";
let adminCookie = "";
let memberCookie = "";
let savedEvalSetting: string | null = null;

beforeAll(async () => {
  server = await connectLocalApp();
  const admin = await signUpWithPassword({ origin: server.origin, name: "Metrics Admin", email: ADMIN_EMAIL, password: PASSWORD });
  adminId = admin.userId;
  await db.user.update({ where: { id: adminId }, data: { role: "ADMIN", status: "ACTIVE" } });
  adminCookie = await signInWithPassword(ADMIN_EMAIL, PASSWORD);
  const member = await signUpWithPassword({ origin: server.origin, name: "Metrics Member", email: MEMBER_EMAIL, password: PASSWORD });
  memberId = member.userId;
  await db.user.update({ where: { id: memberId }, data: { role: "USER", status: "ACTIVE" } });
  memberCookie = await signInWithPassword(MEMBER_EMAIL, PASSWORD);

  const existing = await db.setting.findUnique({ where: { key: "memoryEvalReport" }, select: { value: true } });
  savedEvalSetting = existing?.value ?? null;
  await db.setting.upsert({
    where: { key: "memoryEvalReport" },
    update: { value: JSON.stringify({ ranAt: "2026-12-22T00:00:00.000Z", total: 12, passed: 12, failed: 0, passRate: 1, results: [] }) },
    create: { key: "memoryEvalReport", value: JSON.stringify({ ranAt: "2026-12-22T00:00:00.000Z", total: 12, passed: 12, failed: 0, passRate: 1, results: [] }), group: "ai", label: "Memory eval report" },
  });

  const area = await commitMemory({ scope, key: "metrics.flow.area", value: "Cheras", category: "preference", confidence: 0.9, actorId: memberId });
  const candidate: MemoryCandidate = {
    key: "metrics.flow.shadow",
    value: "near LRT",
    category: "preference",
    confidence: 0.9,
    evidenceQuote: "near LRT",
    sourceMessageIds: ["flow-message"],
    proposedAction: "ADD",
    reason: "metrics flow seed",
  };
  await consolidateMemoryCandidates({ scope, candidates: [candidate], actorId: memberId, sourceMessageId: "flow-shadow" });
  const retrieved = await retrieveMemory({ scopes: [scope], query: "Cheras" });
  await recordMemoryRetrieval({ items: retrieved.items, actorId: memberId, totalTokens: 24 });
  await recordMemoryFeedback({ caller: { id: memberId, role: "USER" }, memoryId: area.id, verdict: "relevant" });
  installAppFetch({ origin: server.origin, cookie: adminCookie });
}, 240_000);

afterAll(async () => {
  cleanup();
  restoreAppFetch();
  await db.aiMemoryEvent.deleteMany({ where: { scopeId: SCOPE_ID } }).catch(() => undefined);
  await db.aiMemory.deleteMany({ where: { scopeId: SCOPE_ID } }).catch(() => undefined);
  if (savedEvalSetting === null) {
    await db.setting.deleteMany({ where: { key: "memoryEvalReport" } }).catch(() => undefined);
  } else {
    await db.setting.upsert({
      where: { key: "memoryEvalReport" },
      update: { value: savedEvalSetting },
      create: { key: "memoryEvalReport", value: savedEvalSetting, group: "ai", label: "Memory eval report" },
    }).catch(() => undefined);
  }
  for (const id of [memberId, adminId].filter(Boolean)) {
    await db.aiDataConsent.deleteMany({ where: { userId: id } }).catch(() => undefined);
    await db.session.deleteMany({ where: { userId: id } }).catch(() => undefined);
    await db.account.deleteMany({ where: { userId: id } }).catch(() => undefined);
    await db.user.deleteMany({ where: { id } }).catch(() => undefined);
  }
  await db.$disconnect();
});

describe("M4 admin memory metrics", () => {
  test("rendered MemoryManager shows aggregate memory metrics and the stored golden eval pass rate", async () => {
    const view = render(<MemoryManager />);
    await waitFor(() => expect(view.getByText("Memory Governance")).toBeTruthy(), WAIT);
    await waitFor(() => expect(view.getByLabelText("Memory metrics")).toBeTruthy(), WAIT);
    expect(view.getByText(/Last 30 days · aggregate metrics/)).toBeTruthy();
    expect(view.getByText("Proposal acceptance")).toBeTruthy();
    expect(view.getByText("Conflict rate")).toBeTruthy();
    expect(view.getByText("Retrieval hit rate")).toBeTruthy();
    expect(view.getByText("Shadow activation mode")).toBeTruthy();
    expect(view.getByText("Golden evals")).toBeTruthy();
    expect(view.getAllByText("100%").length).toBeGreaterThanOrEqual(1);
    expect(view.getByText(/12\/12 passed/)).toBeTruthy();
    expect(view.queryByText("Cheras")).toBeNull();
    cleanup();
  }, 60_000);

  test("metrics API requires an admin session and supports the days window", async () => {
    const memberCall = await fetch(`${server.origin}/api/admin/data/memory/metrics`, {
      headers: { Cookie: memberCookie, Origin: server.origin },
    });
    expect(memberCall.status).toBe(403);
    const anonymous = await anonymousFetch()(`${server.origin}/api/admin/data/memory/metrics`, {
      headers: { Origin: server.origin },
    });
    expect(anonymous.status).toBe(401);
    const adminCall = await fetch(`${server.origin}/api/admin/data/memory/metrics?days=7`, {
      headers: { Cookie: adminCookie, Origin: server.origin },
    });
    expect(adminCall.status).toBe(200);
    const body = (await adminCall.json()) as { metrics?: { available?: boolean; windowDays?: number; eval?: { passRate?: number }; retrieval?: { events?: number } } };
    expect(body.metrics?.available).toBe(true);
    expect(body.metrics?.windowDays).toBe(7);
    expect(body.metrics?.eval?.passRate).toBe(1);
    expect(body.metrics?.retrieval?.events).toBeGreaterThanOrEqual(1);
  });
});
