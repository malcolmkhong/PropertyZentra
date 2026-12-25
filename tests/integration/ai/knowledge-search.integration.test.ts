/**
 * [INPUT]: depends on real Prisma DB, knowledge import/publish/search services and authorized knowledge_search executor
 * [OUTPUT]: proves role-filtered Postgres knowledge retrieval, source dates, stale/archive exclusion and executor citation output
 * [POS]: Phase 2 knowledge retrieval integration test; no external provider network call
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { afterAll, describe, expect, test } from "bun:test";
import { db } from "@/lib/core/db";
import { archiveDocument, importDocument, markDocumentStale, publishDocument, searchApprovedKnowledge } from "@/features/knowledge-base";
import { executeAuthorizedTool } from "@/lib/ai/tools/executors";

const STAMP = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const ids: string[] = [];
const ACTOR = `kb-test-${STAMP}`;

async function createApproved(title: string, scope: "MEMBER" | "AGENT" | "ADMIN" | "ORG", text: string) {
  const imported = await importDocument({ title, text, scope, sourceType: "repo", sourcePath: `test/${STAMP}/${scope}`, actorId: ACTOR });
  expect(imported.ok).toBe(true);
  ids.push(imported.documentId!);
  const published = await publishDocument(imported.documentId!, ACTOR);
  expect(published.ok).toBe(true);
  return imported.documentId!;
}

afterAll(async () => {
  if (ids.length > 0) {
    await db.kbChunk.deleteMany({ where: { documentId: { in: ids } } }).catch(() => undefined);
    await db.kbChange.deleteMany({ where: { documentId: { in: ids } } }).catch(() => undefined);
    await db.kbDocument.deleteMany({ where: { id: { in: ids } } }).catch(() => undefined);
  }
  await db.$disconnect();
});

describe("knowledge retrieval with Postgres full-text search", () => {
  test("role filtering happens before ranking and results include version, date and scope", async () => {
    const memberId = await createApproved(`Member privacy ${STAMP}`, "MEMBER", "Saved search privacy rules explain how member searches remain private.");
    const adminId = await createApproved(`Admin privacy ${STAMP}`, "ADMIN", "Admin privacy runbook for saved search investigations and escalations.");
    const orgId = await createApproved(`Shared privacy ${STAMP}`, "ORG", "Shared saved search privacy practice applies to every role.");

    const member = await searchApprovedKnowledge("saved search privacy", { role: "MEMBER" }, 5);
    expect(member.unavailable).toBe(false);
    const memberIds = member.results.map((result) => result.documentId);
    expect(memberIds).toContain(memberId);
    expect(memberIds).toContain(orgId);
    expect(memberIds).not.toContain(adminId);
    const hit = member.results.find((result) => result.documentId === memberId)!;
    expect(hit.version).toBe(1);
    expect(hit.scope).toBe("MEMBER");
    expect(hit.date).not.toBeNull();

    const admin = await searchApprovedKnowledge("saved search privacy", { role: "ADMIN" }, 5);
    expect(admin.results.map((result) => result.documentId)).toContain(adminId);
    expect(admin.results.map((result) => result.documentId)).not.toContain(memberId);

    await markDocumentStale(memberId, ACTOR, "test stale");
    const afterStale = await searchApprovedKnowledge("saved search privacy", { role: "MEMBER" }, 5);
    expect(afterStale.results.map((result) => result.documentId)).not.toContain(memberId);

    await archiveDocument(orgId, ACTOR, "test archive");
    const afterArchive = await searchApprovedKnowledge("saved search privacy", { role: "MEMBER" }, 5);
    expect(afterArchive.results.map((result) => result.documentId)).not.toContain(orgId);

    const authorization = { ok: true, tool: { name: "knowledge_search" }, policy: { actorRole: "ADMIN" as const } } as never;
    const tool = await executeAuthorizedTool(authorization, { query: "saved search privacy" }, { userId: ACTOR, userName: "KB Test", role: "ADMIN" });
    expect(tool.summary).toContain("Admin privacy");
    const data = tool.data as { results?: Array<{ title: string; version: number; date?: string | null; scope?: string }>; unavailable?: boolean };
    expect(data.unavailable).toBe(false);
    expect(data.results?.some((result) => result.title === `Admin privacy ${STAMP}` && result.version === 1 && Boolean(result.date) && result.scope === "ADMIN")).toBe(true);
  }, 60_000);
});
