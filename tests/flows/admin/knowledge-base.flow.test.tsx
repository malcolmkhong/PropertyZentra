/**
 * [INPUT]: depends on local Next server, real Better Auth fresh admin user, real KbDocument/KbChunk/KbChange rows and rendered KnowledgeManager
 * [OUTPUT]: proves admin knowledge import/edit/publish/archive/stale/overdue/rollback/search-test UI, role-filtered retrieval with dates and snapshot audit rows
 * [POS]: real user-flow test for Phase 2 knowledge-base admin workflow and citation metadata
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import "../../setup/dom";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { cleanup, render, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { db } from "@/lib/core/db";
import { KnowledgeManager } from "@/app/(admin)/admin/data/knowledge/_components/knowledge-manager";
import { searchApprovedKnowledge } from "@/features/knowledge-base";
import { connectLocalApp, installAppFetch, restoreAppFetch, signInWithPassword, signUpWithPassword, type LocalApp } from "../../support/app-client";

const PASSWORD = "workflow-admin-pass-2026";
const STAMP = Date.now();
const WAIT = { timeout: 20_000, interval: 250 };
const ADMIN_EMAIL = `kb-admin-${STAMP}@gmail.com`;
const TITLE = `KB flow ${STAMP}`;

let server: LocalApp;
let adminId = "";
let adminCookie = "";

async function until<T>(read: () => T | Promise<T>, ok: (value: T) => boolean, timeout = 20_000): Promise<T> {
  const started = Date.now();
  for (;;) {
    const value = await read();
    if (ok(value)) return value;
    if (Date.now() - started >= timeout) throw new Error("Timed out waiting for condition");
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

async function cleanupDocs() {
  const docs = await db.kbDocument.findMany({
    where: { OR: [{ title: { contains: STAMP.toString() } }, { sourcePath: { startsWith: "builtin/" }, title: { contains: "PropertyZentra" } }] },
    select: { id: true },
  }).catch(() => []);
  const ids = docs.map((doc) => doc.id);
  if (ids.length > 0) {
    await db.kbChunk.deleteMany({ where: { documentId: { in: ids } } }).catch(() => undefined);
    await db.kbChange.deleteMany({ where: { documentId: { in: ids } } }).catch(() => undefined);
    await db.kbDocument.deleteMany({ where: { id: { in: ids } } }).catch(() => undefined);
  }
  return ids;
}

beforeAll(async () => {
  server = await connectLocalApp();
  installAppFetch({ origin: server.origin, cookie: "" });
  const admin = await signUpWithPassword({ origin: server.origin, name: "KB Admin", email: ADMIN_EMAIL, password: PASSWORD });
  adminId = admin.userId;
  await db.user.update({ where: { id: adminId }, data: { role: "ADMIN", status: "ACTIVE" } });
  adminCookie = await signInWithPassword(ADMIN_EMAIL, PASSWORD);
  await cleanupDocs();
}, 240_000);

afterAll(async () => {
  cleanup();
  restoreAppFetch();
  await cleanupDocs();
  await db.systemLog.deleteMany({ where: { action: "knowledge", meta: { contains: adminId } } }).catch(() => undefined);
  await db.session.deleteMany({ where: { userId: adminId } }).catch(() => undefined);
  await db.account.deleteMany({ where: { userId: adminId } }).catch(() => undefined);
  await db.user.deleteMany({ where: { id: adminId } }).catch(() => undefined);
  await db.$disconnect();
});

function headers(): HeadersInit {
  return { Cookie: adminCookie, "Content-Type": "application/json" };
}

describe("knowledge-base admin workflow and citations", () => {
  test("admin UI imports, edits, publishes, searches, rolls back, marks stale and archives with snapshots", async () => {
    installAppFetch({ origin: server.origin, cookie: adminCookie });
    const view = render(<KnowledgeManager />);
    await waitFor(() => expect(view.getByText("Knowledge Base")).toBeTruthy(), WAIT);

    const titleInput = view.getByLabelText("Document title");
    const textInput = view.getByLabelText("Approved guidance text");
    await userEvent.type(titleInput, TITLE);
    await userEvent.type(textInput, "Member saved searches stay private and can be renamed from the account page.");
    await userEvent.click(view.getByRole("button", { name: "Import draft" }));

    const doc = await until(
      () => db.kbDocument.findFirst({ where: { title: TITLE } }),
      (row) => row?.status === "DRAFT",
    );
    expect(doc?.version).toBe(1);
    const initialChunks = await db.kbChunk.findMany({ where: { documentId: doc!.id, status: "active" } });
    expect(initialChunks.length).toBeGreaterThan(0);

    const row = () => {
      const cell = view.queryByText(TITLE);
      const tr = cell?.closest("tr");
      if (!tr) throw new Error("document row not found");
      return tr as HTMLElement;
    };
    const rowText = () => row().textContent ?? "";
    const waitRow = (needle: string) => until(() => rowText(), (text) => text.includes(needle));
    await until(() => view.queryByText(TITLE), (node) => node !== null);
    await userEvent.click(within(row()).getByRole("button", { name: "Publish" }));
    await until(() => db.kbDocument.findUnique({ where: { id: doc!.id } }), (row) => row?.status === "APPROVED");

    await userEvent.click(within(row()).getByRole("button", { name: "Edit" }));
    const editText = await view.findByLabelText("Approved guidance text");
    await userEvent.clear(editText);
    await userEvent.type(editText, "Updated member saved-search guidance: members can rename and delete saved searches.");
    await userEvent.click(view.getByRole("button", { name: "Save edit" }));
    await until(() => db.kbDocument.findUnique({ where: { id: doc!.id } }), (row) => row?.status === "DRAFT" && row.version === 2);
    await waitRow("DRAFT");
    await waitRow("v2");
    await userEvent.click(within(row()).getByRole("button", { name: "Publish" }));
    await until(() => db.kbDocument.findUnique({ where: { id: doc!.id } }), (row) => row?.status === "APPROVED" && row.version === 2);
    await waitRow("APPROVED");

    await userEvent.click(within(row()).getByRole("button", { name: "History" }));
    const history = await view.findByRole("region", { name: "Knowledge document history" });
    expect(history.textContent).toContain("v2");
    expect(history.textContent).toContain("v1");
    await userEvent.click(within(history).getByRole("button", { name: "Rollback v1" }));
    await until(() => db.kbDocument.findUnique({ where: { id: doc!.id } }), (row) => row?.version === 1 && row.status === "APPROVED");
    await waitRow("v1");
    await waitRow("APPROVED");
    const restored = await db.kbChunk.findMany({ where: { documentId: doc!.id, documentVersion: 1, status: "active" } });
    expect(restored.map((chunk) => chunk.text).join(" ")).toContain("Member saved searches stay private");
    const changes = await db.kbChange.findMany({ where: { documentId: doc!.id }, orderBy: { createdAt: "asc" } });
    expect(changes.some((change) => change.action === "rollback" && change.afterJson?.includes("Member saved searches stay private"))).toBe(true);

    const searchInput = view.getByLabelText("Search test query");
    await userEvent.type(searchInput, "saved searches private");
    await userEvent.click(view.getByRole("button", { name: "Run search" }));
    const results = await view.findByRole("list", { name: "Search test results" });
    expect(results.textContent).toContain(TITLE);
    expect(results.textContent).toContain("v1");

    await waitRow("APPROVED");
    await userEvent.click(within(row()).getByRole("button", { name: "Mark stale" }));
    await until(() => db.kbDocument.findUnique({ where: { id: doc!.id } }), (row) => row?.status === "STALE");
    await waitRow("STALE");
    const staleSearch = await searchApprovedKnowledge("saved searches private", { role: "MEMBER" }, 5);
    expect(staleSearch.results.some((result) => result.documentId === doc!.id)).toBe(false);

    await userEvent.click(within(row()).getByRole("button", { name: "Publish" }));
    await until(() => db.kbDocument.findUnique({ where: { id: doc!.id } }), (row) => row?.status === "APPROVED");
    await waitRow("APPROVED");
    await userEvent.click(within(row()).getByRole("button", { name: "Archive" }));
    await until(() => db.kbDocument.findUnique({ where: { id: doc!.id } }), (row) => row?.status === "ARCHIVED");
    const archivedChunks = await db.kbChunk.findMany({ where: { documentId: doc!.id, status: "active" } });
    await waitRow("ARCHIVED");
    expect(archivedChunks).toHaveLength(0);
    cleanup();
  }, 120_000);

  test("role-filtered API search denies wrong role before ranking, returns dates, and marks overdue stale", async () => {
    const memberDoc = await db.kbDocument.create({
      data: { scope: "MEMBER", title: `KB member ${STAMP}`, status: "APPROVED", version: 1, language: "en", accessLevel: "role", sourcePath: "test/member", createdBy: adminId, updatedBy: adminId, effectiveAt: new Date("2026-12-01T00:00:00Z") },
    });
    const adminDoc = await db.kbDocument.create({
      data: { scope: "ADMIN", title: `KB admin ${STAMP}`, status: "APPROVED", version: 1, language: "en", accessLevel: "role", sourcePath: "test/admin", createdBy: adminId, updatedBy: adminId, effectiveAt: new Date("2026-12-01T00:00:00Z") },
    });
    for (const id of [memberDoc.id, adminDoc.id]) {
      await db.kbChunk.create({
        data: { documentId: id, documentVersion: 1, ordinal: 0, text: "Escalation checklist for viewing appointment disputes and consent.", tokenCount: 12, contentHash: `sha256:${id}`, status: "active" },
      });
    }
    const memberSearch = await fetch(`${server.origin}/api/admin/data/knowledge`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ action: "search", query: "viewing appointment disputes", role: "MEMBER" }),
    });
    expect(memberSearch.status).toBe(200);
    const memberBody = await memberSearch.json() as { ok?: boolean; results?: Array<{ documentId: string; title: string; date?: string | null; version: number }> };
    expect(memberBody.results?.map((result) => result.documentId)).toEqual([memberDoc.id]);
    expect(memberBody.results?.[0]?.date).toBe("2026-12-01T00:00:00.000Z");
    expect(memberBody.results?.[0]?.version).toBe(1);

    const adminSearch = await fetch(`${server.origin}/api/admin/data/knowledge`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ action: "search", query: "viewing appointment disputes", role: "ADMIN" }),
    });
    const adminBody = await adminSearch.json() as { results?: Array<{ documentId: string }> };
    expect(adminBody.results?.map((result) => result.documentId)).toEqual([adminDoc.id]);

    await db.kbDocument.update({ where: { id: memberDoc.id }, data: { reviewAt: new Date("2026-12-20T00:00:00Z") } });
    const overdue = await fetch(`${server.origin}/api/admin/data/knowledge`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ action: "mark_overdue", reason: "Phase 2 review" }),
    });
    expect(overdue.status).toBe(200);
    const updated = await db.kbDocument.findUnique({ where: { id: memberDoc.id } });
    expect(updated?.status).toBe("STALE");
  }, 60_000);
});

