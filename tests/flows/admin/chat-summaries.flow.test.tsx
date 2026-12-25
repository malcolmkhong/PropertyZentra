/**
 * [INPUT]: depends on local Next server, real Better Auth admin user, real AiChatSummary row, consent rows, audit log and rendered SummaryManager
 * [OUTPUT]: proves admin chat-summary list hides summary text, detail requires reason + owner consent, writes audit rows, and rendered inspection works
 * [POS]: real user-flow test for Phase 3 chat summary inspection and audit
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import "../../setup/dom";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cleanup, render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { db } from "@/lib/core/db";
import { SummaryManager } from "@/app/(admin)/admin/data/summaries/_components/summary-manager";
import { connectLocalApp, installAppFetch, restoreAppFetch, signInWithPassword, signUpWithPassword, type LocalApp } from "../../support/app-client";

const PASSWORD = "workflow-admin-pass-2026";
const STAMP = Date.now();
const ADMIN_EMAIL = `summary-admin-${STAMP}@gmail.com`;
const SESSION_TITLE = `Summary inspection ${STAMP}`;
const SUMMARY_TEXT = `Private rolling summary ${STAMP}: member discussed financing options.`;

let server: LocalApp;
let adminId = "";
let adminCookie = "";
let sessionId = "";
let summaryId = "";

async function setInternalConsent(active: boolean) {
  const { setConsent } = await import("@/features/consent");
  await setConsent(adminId, "AI_PROCESSING_INTERNAL", active, "2026-12-26", "summary-flow");
}

async function until<T>(read: () => T | Promise<T>, ok: (value: T) => boolean, timeout = 20_000): Promise<T> {
  const started = Date.now();
  for (;;) {
    const value = await read();
    if (ok(value)) return value;
    if (Date.now() - started >= timeout) throw new Error("Timed out waiting for condition");
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

beforeAll(async () => {
  server = await connectLocalApp();
  installAppFetch({ origin: server.origin, cookie: "" });
  const admin = await signUpWithPassword({ origin: server.origin, name: "Summary Admin", email: ADMIN_EMAIL, password: PASSWORD });
  adminId = admin.userId;
  await db.user.update({ where: { id: adminId }, data: { role: "ADMIN", status: "ACTIVE" } });
  adminCookie = await signInWithPassword(ADMIN_EMAIL, PASSWORD);
  await setInternalConsent(true);
  const session = await db.chatSession.create({ data: { userId: adminId, assistant: "ADMIN", title: SESSION_TITLE, messageCount: 6 } });
  sessionId = session.id;
  const row = await db.aiChatSummary.create({
    data: { chatSessionId: sessionId, summary: SUMMARY_TEXT, tokenEstimate: 20, status: "active" },
  });
  summaryId = row.id;
}, 240_000);

afterAll(async () => {
  cleanup();
  restoreAppFetch();
  if (summaryId) await db.aiChatSummary.deleteMany({ where: { id: summaryId } }).catch(() => undefined);
  if (sessionId) await db.chatSession.deleteMany({ where: { id: sessionId } }).catch(() => undefined);
  await db.systemLog.deleteMany({ where: { action: "chat_summary_inspect", meta: { contains: sessionId } } }).catch(() => undefined);
  if (adminId) {
    await db.aiDataConsent.deleteMany({ where: { userId: adminId } }).catch(() => undefined);
    await db.session.deleteMany({ where: { userId: adminId } }).catch(() => undefined);
    await db.account.deleteMany({ where: { userId: adminId } }).catch(() => undefined);
    await db.user.deleteMany({ where: { id: adminId } }).catch(() => undefined);
  }
  await db.$disconnect();
});

describe("admin chat summary inspection", () => {
  test("list hides text; detail requires reason and owner consent and writes an audit row", async () => {
    const anonymous = await fetch(`${server.origin}/api/admin/data/summaries`);
    expect(anonymous.status).toBe(401);
    const list = await fetch(`${server.origin}/api/admin/data/summaries`, { headers: { Cookie: adminCookie } });
    expect(list.status).toBe(200);
    const listText = await list.text();
    expect(listText).not.toContain(SUMMARY_TEXT);
    const body = JSON.parse(listText) as { summaries?: Array<{ id: string; sessionTitle: string; assistant: string }> };
    const row = body.summaries?.find((item) => item.id === summaryId);
    expect(row).toMatchObject({ sessionTitle: SESSION_TITLE, assistant: "ADMIN" });

    const noReason = await fetch(`${server.origin}/api/admin/data/summaries`, {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ id: summaryId, reason: "" }),
    });
    expect(noReason.status).toBe(400);

    const inspected = await fetch(`${server.origin}/api/admin/data/summaries`, {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ id: summaryId, reason: "Support ticket check" }),
    });
    expect(inspected.status).toBe(200);
    const inspectedBody = await inspected.json() as { ok?: boolean; summary?: { summary?: string } };
    expect(inspectedBody.ok).toBe(true);
    expect(inspectedBody.summary?.summary).toBe(SUMMARY_TEXT);
    const audit = await db.systemLog.findFirst({ where: { action: "chat_summary_inspect", meta: { contains: sessionId } } });
    expect(audit?.meta).toContain("Support ticket check");
    expect(audit?.meta).not.toContain(SUMMARY_TEXT);

    await setInternalConsent(false);
    const noConsent = await fetch(`${server.origin}/api/admin/data/summaries`, {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ id: summaryId, reason: "Support ticket check" }),
    });
    expect(noConsent.status).toBe(400);
    expect(((await noConsent.json()) as { error?: string }).error).toContain("consent");
    await setInternalConsent(true);
  }, 60_000);

  test("admin UI inspects summary only after entering a reason", async () => {
    installAppFetch({ origin: server.origin, cookie: adminCookie });
    const view = render(<SummaryManager />);
    await until(() => view.queryByText(SESSION_TITLE), (node) => node !== null);
    expect(view.queryByText(SUMMARY_TEXT)).toBeNull();
    const row = view.getByText(SESSION_TITLE).closest("tr")!;
    await userEvent.click(within(row).getByRole("button", { name: "Inspect" }));
    const reason = await view.findByLabelText("Inspection reason");
    await userEvent.type(reason, "Owner support review");
    await userEvent.click(view.getByRole("button", { name: "Inspect summary" }));
    await until(() => view.queryByText(SUMMARY_TEXT), (node) => node !== null);
    const audits = await db.systemLog.count({ where: { action: "chat_summary_inspect", meta: { contains: sessionId } } });
    expect(audits).toBeGreaterThanOrEqual(1);
    cleanup();
  }, 60_000);
});
