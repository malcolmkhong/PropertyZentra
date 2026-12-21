/**
 * [INPUT]: depends on local Next server, real Better Auth admin/member users, real consent/chat/memory rows and rendered MemoryManager
 * [OUTPUT]: proves the admin Consolidate now button calls the reason-gated endpoint, records an audit row and respects role/consent boundaries
 * [POS]: real admin user-flow test for M2 memory consolidation
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import "../../setup/dom";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cleanup, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { db } from "@/lib/core/db";
import { commitMemory } from "@/features/memory";
import type { MemoryScope } from "@/features/memory";
import { installAppFetch, restoreAppFetch, connectLocalApp, signInWithPassword, signUpWithPassword, type LocalApp } from "../../support/app-client";
import { MemoryManager } from "@/app/(admin)/admin/data/memory/_components/memory-manager";

const PASSWORD = "workflow-admin-pass-2026";
const STAMP = Date.now().toString(36);
const ADMIN_EMAIL = `memory-admin-${STAMP}@gmail.com`;
const MEMBER_EMAIL = `memory-member-${STAMP}@gmail.com`;
const ADMIN_NAME = `Memory Admin ${STAMP}`;
const WAIT = { timeout: 20_000, interval: 250 };
const TEST_STARTED_AT = new Date();

let server: LocalApp;
let adminId = "";
let adminCookie = "";
let memberId = "";
let memberCookie = "";
let memoryId = "";
let sessionId = "";

const memberScope = (): MemoryScope => ({
  scopeType: "MEMBER",
  scopeId: memberId,
  assistant: "MEMBER",
  namespace: "MEMBER_HOME_SEARCH",
  accessLevel: "private",
});

beforeAll(async () => {
  server = await connectLocalApp();
  const admin = await signUpWithPassword({ origin: server.origin, name: ADMIN_NAME, email: ADMIN_EMAIL, password: PASSWORD });
  adminId = admin.userId;
  await db.user.update({ where: { id: adminId }, data: { role: "ADMIN", status: "ACTIVE" } });
  adminCookie = await signInWithPassword(ADMIN_EMAIL, PASSWORD);
  const member = await signUpWithPassword({ origin: server.origin, name: "Memory Member", email: MEMBER_EMAIL, password: PASSWORD });
  memberId = member.userId;
  await db.user.update({ where: { id: memberId }, data: { role: "USER", status: "ACTIVE" } });
  memberCookie = await signInWithPassword(MEMBER_EMAIL, PASSWORD);
  const { setConsent } = await import("@/features/consent");
  await setConsent(memberId, "AI_MEMORY", true, "2026-12-21", "flow-test");
  await setConsent(memberId, "AI_PROCESSING_INTERNAL", true, "2026-12-21", "flow-test");
  const created = await commitMemory({ scope: memberScope(), key: "home_search.area", value: "Cheras", category: "preference", confidence: 0.9, actorId: memberId });
  memoryId = created.id;
  const session = await db.chatSession.create({ data: { userId: memberId, assistant: "MEMBER", title: "Admin consolidation" } });
  sessionId = session.id;
  await db.chatMessage.create({ data: { sessionId, role: "USER", content: "Please remember that my deal breaker is must have parking" } });
  await db.chatMessage.create({ data: { sessionId, role: "ASSISTANT", content: "Noted." } });
  installAppFetch({ origin: server.origin, cookie: adminCookie });
}, 240_000);

afterAll(async () => {
  cleanup();
  restoreAppFetch();
  if (memberId) {
    await db.chatSession.deleteMany({ where: { userId: memberId } }).catch(() => undefined);
    await db.aiMemory.deleteMany({ where: { scopeId: memberId } }).catch(() => undefined);
    await db.aiMemoryEvent.deleteMany({ where: { scopeId: memberId } }).catch(() => undefined);
  }
  for (const id of [memberId, adminId].filter(Boolean)) {
    await db.aiDataConsent.deleteMany({ where: { userId: id } }).catch(() => undefined);
    await db.session.deleteMany({ where: { userId: id } }).catch(() => undefined);
    await db.account.deleteMany({ where: { userId: id } }).catch(() => undefined);
    await db.user.deleteMany({ where: { id } }).catch(() => undefined);
  }
  await db.systemLog.deleteMany({ where: { action: "memory_consolidate", createdAt: { gte: TEST_STARTED_AT } } }).catch(() => undefined);
  await db.$disconnect();
});

describe("M2 admin memory consolidation", () => {
  test("rendered MemoryManager runs reason-gated consolidation from the detail panel", async () => {
    const view = render(<MemoryManager />);
    await waitFor(() => expect(view.getByText("Memory Governance")).toBeTruthy(), WAIT);
    await waitFor(() => expect(view.getByText("home_search.area")).toBeTruthy(), WAIT);
    const row = view.getByText("home_search.area").closest("tr") as HTMLElement;
    expect(row).toBeTruthy();
    const reasonInput = view.getByLabelText("Support reason") as HTMLInputElement;
    await userEvent.clear(reasonInput);
    await userEvent.type(reasonInput, "support ticket 4242");
    const openButton = Array.from(row.querySelectorAll("button")).find((button) => button.textContent?.includes("View")) as HTMLButtonElement;
    expect(openButton).toBeTruthy();
    await userEvent.click(openButton);
    await waitFor(() => expect(view.getByText(/Edit MEMBER_HOME_SEARCH\.home_search\.area/)).toBeTruthy(), WAIT);
    await waitFor(() => expect(view.getByText("Revision history")).toBeTruthy(), WAIT);
    expect(view.getByText(/#1 · created/)).toBeTruthy();
    const textarea = view.baseElement.querySelector("textarea") as HTMLTextAreaElement;
    expect(textarea).toBeTruthy();
    await userEvent.clear(textarea);
    await userEvent.type(textarea, '"Cheras, Kuala Lumpur"');
    await userEvent.click(view.getByRole("button", { name: "Save" }));
    await waitFor(async () => {
      const row = await db.aiMemory.findUnique({ where: { id: memoryId } });
      expect(JSON.parse(row?.value ?? '""')).toBe("Cheras, Kuala Lumpur");
    }, WAIT);
    await waitFor(() => expect(view.getByText("home_search.area")).toBeTruthy(), WAIT);
    const editedRow = view.getByText("home_search.area").closest("tr") as HTMLElement;
    const reopen = Array.from(editedRow.querySelectorAll("button")).find((button) => button.textContent?.includes("View")) as HTMLButtonElement;
    await userEvent.click(reopen);
    await waitFor(() => expect(view.getByText(/#2 · edited/)).toBeTruthy(), WAIT);
    expect(view.baseElement.textContent).toContain("support ticket 4242");
    await userEvent.click(view.getByRole("button", { name: /Consolidate now/i }));

    await waitFor(async () => {
      const draft = await db.aiMemory.findFirst({ where: { scopeId: memberId, sourceChatId: sessionId, key: "home_search.deal_breaker" } });
      expect(draft?.status).toBe("draft");
      expect(draft?.sourceType).toBe("assistant_inferred");
      expect(JSON.parse(draft?.value ?? '""')).toBe("must have parking");
      expect(await db.aiMemoryRevision.count({ where: { memoryId: draft!.id, action: "proposed" } })).toBe(1);
    }, WAIT);
    const audit = await db.systemLog.findFirst({ where: { action: "memory_consolidate", createdAt: { gte: TEST_STARTED_AT } }, orderBy: { createdAt: "desc" } });
    expect(audit?.message ?? "").toContain(ADMIN_NAME);
    cleanup();
  }, 60_000);

  test("admin consolidation enforces admin role, memory consent and request validation", async () => {
    const memberCall = await fetch(`${server.origin}/api/admin/data/memory/consolidate`, {
      method: "POST",
      headers: { Cookie: memberCookie, "Content-Type": "application/json", Origin: server.origin },
      body: JSON.stringify({ memoryId, reason: "should fail" }),
    });
    expect(memberCall.status).toBe(403);

    const { setConsent } = await import("@/features/consent");
    await setConsent(memberId, "AI_MEMORY", false, "2026-12-21", "flow-test");
    const consentBlocked = await fetch(`${server.origin}/api/admin/data/memory/consolidate`, {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json", Origin: server.origin },
      body: JSON.stringify({ memoryId, reason: "consent check" }),
    });
    expect(consentBlocked.status).toBe(403);
    await setConsent(memberId, "AI_MEMORY", true, "2026-12-21", "flow-test");

    const missingReason = await fetch(`${server.origin}/api/admin/data/memory/consolidate`, {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json", Origin: server.origin },
      body: JSON.stringify({ memoryId, reason: "x" }),
    });
    expect(missingReason.status).toBe(400);
    const missingMemory = await fetch(`${server.origin}/api/admin/data/memory/consolidate`, {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json", Origin: server.origin },
      body: JSON.stringify({ memoryId: "missing-memory-id", reason: "support check" }),
    });
    expect(missingMemory.status).toBe(404);
  });
});
