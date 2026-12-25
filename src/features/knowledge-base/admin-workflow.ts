/**
 * [INPUT]: depends on Prisma KbDocument/KbChunk/KbChange rows, db-search searchApprovedKnowledge and seed-docs manifest
 * [OUTPUT]: exports document import/edit/publish/archive/stale/rollback/seed-import services and snapshot types; admin-read.ts owns list/detail/search-test reads
 * [POS]: knowledge-base write layer; every mutation is versioned and audited through KbChange with full before/after snapshots
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { createHash } from "node:crypto";
import { db } from "@/lib/core/db";
import type { KnowledgeDocumentSummary } from "./db-search";
import { SEED_KNOWLEDGE_DOCUMENTS } from "./seed-docs";
import type { KnowledgeRole } from "./types";

type DocumentScope = KnowledgeRole | "ORG";

// Snapshot helpers are shared with admin-read; snapshots include full chunk text for rollback.

type SnapshotChunk = { text: string; tokenCount: number };

export type KnowledgeAdminDocument = KnowledgeDocumentSummary & {
  status: string;
  ownerId: string | null;
  reviewAt: string | null;
  expiresAt: string | null;
  updatedAt: string;
  chunkCount: number;
  reviewDue: boolean;
};

export type KnowledgeSnapshot = {
  version: number;
  title: string;
  scope: string;
  language: string;
  sourceType: string;
  sourcePath: string | null;
  sourceUrl: string | null;
  ownerId: string | null;
  accessLevel: string;
  effectiveAt: string | null;
  reviewAt: string | null;
  expiresAt: string | null;
  chunks: SnapshotChunk[];
};

export type ImportDocumentInput = {
  title: string;
  text: string;
  scope: DocumentScope;
  language?: string;
  sourceType?: string;
  sourcePath?: string | null;
  sourceUrl?: string | null;
  accessLevel?: string;
  effectiveAt?: string | null;
  reviewAt?: string | null;
  expiresAt?: string | null;
  actorId: string;
};

const SCOPES: readonly DocumentScope[] = ["MEMBER", "INVESTOR", "AGENT", "ADMIN", "ORG"];
const ACCESS_LEVELS = ["public", "role", "org", "admin", "private"] as const;
const MAX_TEXT = 60_000;

function chunkText(text: string, maxChars = 1200): string[] {
  return text
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean)
    .flatMap((part) => {
      if (part.length <= maxChars) return [part];
      const chunks: string[] = [];
      for (let i = 0; i < part.length; i += maxChars) chunks.push(part.slice(i, i + maxChars));
      return chunks;
    });
}

function chunkRows(text: string): SnapshotChunk[] {
  return chunkText(text).map((part) => ({ text: part, tokenCount: Math.ceil(part.length / 4) }));
}

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

function parseDate(value: unknown, field: string): { ok: true; value: Date | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === "") return { ok: true, value: null };
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? { ok: false, error: `${field} must be an ISO date` } : { ok: true, value };
  if (typeof value !== "string") return { ok: false, error: `${field} must be an ISO date` };
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { ok: false, error: `${field} must be an ISO date` };
  return { ok: true, value: date };
}

function validateFields(input: { title: string; text: string; scope: string; accessLevel: string }): string | null {
  if (input.title.trim().length < 2 || input.title.trim().length > 200) return "title must be 2–200 characters";
  if (input.text.trim().length < 20) return "text must contain at least 20 characters";
  if (input.text.length > MAX_TEXT) return `text must be at most ${MAX_TEXT} characters`;
  if (!SCOPES.includes(input.scope as DocumentScope)) return "scope must be MEMBER, INVESTOR, AGENT, ADMIN or ORG";
  if (!(ACCESS_LEVELS as readonly string[]).includes(input.accessLevel)) return "invalid access level";
  return null;
}

function contentHash(text: string): string {
  return `sha256:${createHash("sha256").update(text).digest("hex")}`;
}

async function writeChunks(documentId: string, version: number, chunks: readonly SnapshotChunk[]): Promise<void> {
  for (const [index, chunk] of chunks.entries()) {
    await db.kbChunk.create({
      data: {
        documentId,
        documentVersion: version,
        ordinal: index,
        text: chunk.text,
        tokenCount: chunk.tokenCount,
        contentHash: contentHash(chunk.text),
        status: "active",
      },
    });
  }
}

async function archiveActiveChunks(documentId: string): Promise<void> {
  await db.kbChunk.updateMany({ where: { documentId, status: "active" }, data: { status: "archived" } });
}

async function activeChunks(documentId: string, version: number): Promise<SnapshotChunk[]> {
  const rows = await db.kbChunk.findMany({
    where: { documentId, documentVersion: version, status: "active" },
    orderBy: { ordinal: "asc" },
    select: { text: true, tokenCount: true },
  });
  return rows;
}

function snapshotOf(
  doc: {
    version: number; title: string; scope: string; language: string; sourceType: string;
    sourcePath: string | null; sourceUrl: string | null; ownerId: string | null;
    accessLevel: string; effectiveAt: Date | null; reviewAt: Date | null; expiresAt: Date | null;
  },
  chunks: readonly SnapshotChunk[],
): KnowledgeSnapshot {
  return {
    version: doc.version,
    title: doc.title,
    scope: doc.scope,
    language: doc.language,
    sourceType: doc.sourceType,
    sourcePath: doc.sourcePath ?? null,
    sourceUrl: doc.sourceUrl ?? null,
    ownerId: doc.ownerId ?? null,
    accessLevel: doc.accessLevel,
    effectiveAt: iso(doc.effectiveAt),
    reviewAt: iso(doc.reviewAt),
    expiresAt: iso(doc.expiresAt),
    chunks: chunks.map((chunk) => ({ text: chunk.text, tokenCount: chunk.tokenCount })),
  };
}

export function parseSnapshot(value: string | null | undefined): KnowledgeSnapshot | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<KnowledgeSnapshot>;
    if (typeof parsed.version !== "number" || typeof parsed.title !== "string" || !Array.isArray(parsed.chunks)) return null;
    if (!parsed.chunks.every((chunk) => chunk && typeof chunk.text === "string")) return null;
    return parsed as KnowledgeSnapshot;
  } catch {
    return null;
  }
}

async function recordChange(input: {
  documentId: string; action: string; before?: KnowledgeSnapshot | null; after?: KnowledgeSnapshot | null;
  actorId: string; reason?: string | null;
}): Promise<void> {
  await db.kbChange.create({
    data: {
      documentId: input.documentId,
      action: input.action,
      beforeJson: input.before ? JSON.stringify(input.before) : null,
      afterJson: input.after ? JSON.stringify(input.after) : null,
      actorId: input.actorId,
      reason: input.reason ?? null,
    },
  });
}

export async function importDocument(input: ImportDocumentInput): Promise<{ ok: boolean; documentId?: string; chunks?: number; error?: string }> {
  const accessLevel = input.accessLevel ?? "role";
  const scope = input.scope ?? "MEMBER";
  const invalid = validateFields({ title: input.title ?? "", text: input.text ?? "", scope, accessLevel });
  if (invalid) return { ok: false, error: invalid };
  const dates = await Promise.all([
    parseDate(input.effectiveAt, "effectiveAt"),
    parseDate(input.reviewAt, "reviewAt"),
    parseDate(input.expiresAt, "expiresAt"),
  ]);
  const dateError = dates.find((value) => !value.ok);
  if (dateError && !dateError.ok) return { ok: false, error: dateError.error };
  const [effectiveAt, reviewAt, expiresAt] = dates.map((value) => (value.ok ? value.value : null));
  const chunks = chunkRows(input.text.trim());
  if (chunks.length === 0) return { ok: false, error: "no chunks could be created" };
  try {
    const doc = await db.kbDocument.create({
      data: {
        scope,
        title: input.title.trim(),
        sourceType: input.sourceType ?? "manual",
        sourcePath: input.sourcePath ?? null,
        sourceUrl: input.sourceUrl ?? null,
        status: "DRAFT",
        version: 1,
        language: input.language ?? "en",
        accessLevel,
        effectiveAt,
        reviewAt,
        expiresAt,
        createdBy: input.actorId,
        updatedBy: input.actorId,
      },
    });
    await writeChunks(doc.id, 1, chunks);
    await recordChange({
      documentId: doc.id,
      action: "create",
      after: snapshotOf(doc, chunks),
      actorId: input.actorId,
      reason: "admin import",
    });
    return { ok: true, documentId: doc.id, chunks: chunks.length };
  } catch {
    return { ok: false, error: "Knowledge tables are not available in this database yet" };
  }
}

export async function updateDocument(
  documentId: string,
  input: Omit<ImportDocumentInput, "actorId">,
  actorId: string,
  reason = "admin edit",
): Promise<{ ok: boolean; version?: number; error?: string }> {
  const accessLevel = input.accessLevel ?? "role";
  const scope = input.scope ?? "MEMBER";
  const invalid = validateFields({ title: input.title ?? "", text: input.text ?? "", scope, accessLevel });
  if (invalid) return { ok: false, error: invalid };
  try {
    const doc = await db.kbDocument.findUnique({ where: { id: documentId } });
    if (!doc) return { ok: false, error: "document not found" };
    const dates = await Promise.all([
      parseDate(input.effectiveAt === undefined ? doc.effectiveAt : input.effectiveAt, "effectiveAt"),
      parseDate(input.reviewAt === undefined ? doc.reviewAt : input.reviewAt, "reviewAt"),
      parseDate(input.expiresAt === undefined ? doc.expiresAt : input.expiresAt, "expiresAt"),
    ]);
    const dateError = dates.find((value) => !value.ok);
    if (dateError && !dateError.ok) return { ok: false, error: dateError.error };
    const [effectiveAt, reviewAt, expiresAt] = dates.map((value) => (value.ok ? value.value : null));
    const before = snapshotOf(doc, await activeChunks(documentId, doc.version));
    const nextVersion = doc.status === "APPROVED" ? doc.version + 1 : doc.version;
    const chunks = chunkRows(input.text.trim());
    await archiveActiveChunks(documentId);
    await writeChunks(documentId, nextVersion, chunks);
    const updated = await db.kbDocument.update({
      where: { id: documentId },
      data: {
        title: input.title.trim(),
        scope,
        language: input.language ?? doc.language,
        sourceType: input.sourceType ?? doc.sourceType,
        sourcePath: input.sourcePath === undefined ? doc.sourcePath : input.sourcePath,
        sourceUrl: input.sourceUrl === undefined ? doc.sourceUrl : input.sourceUrl,
        accessLevel,
        effectiveAt,
        reviewAt,
        expiresAt,
        version: nextVersion,
        status: "DRAFT",
        updatedBy: actorId,
      },
    });
    await recordChange({ documentId, action: "edit", before, after: snapshotOf(updated, chunks), actorId, reason });
    return { ok: true, version: nextVersion };
  } catch {
    return { ok: false, error: "Knowledge tables are not available in this database yet" };
  }
}

export async function publishDocument(documentId: string, actorId: string, reason = "admin publish"): Promise<{ ok: boolean; version?: number; error?: string }> {
  try {
    const doc = await db.kbDocument.findUnique({ where: { id: documentId } });
    if (!doc) return { ok: false, error: "document not found" };
    if (doc.status === "ARCHIVED") return { ok: false, error: "archived documents must be edited or rolled back before publishing" };
    if (!SCOPES.includes(doc.scope as DocumentScope)) return { ok: false, error: "invalid document scope" };
    const now = new Date();
    if (doc.reviewAt && doc.reviewAt.getTime() <= now.getTime()) return { ok: false, error: "review date is in the past; update the review date first" };
    if (doc.expiresAt && doc.expiresAt.getTime() <= now.getTime()) return { ok: false, error: "expiry date is in the past; update the expiry date first" };
    const chunks = await activeChunks(documentId, doc.version);
    if (chunks.length === 0) return { ok: false, error: "document has no active chunks; edit or roll back before publishing" };
    const before = snapshotOf(doc, chunks);
    const updated = await db.kbDocument.update({
      where: { id: documentId },
      data: { status: "APPROVED", effectiveAt: doc.effectiveAt ?? now, updatedBy: actorId },
    });
    await recordChange({ documentId, action: "publish", before, after: snapshotOf(updated, chunks), actorId, reason });
    return { ok: true, version: updated.version };
  } catch {
    return { ok: false, error: "Knowledge tables are not available in this database yet" };
  }
}

export async function archiveDocument(documentId: string, actorId: string, reason = "admin archive"): Promise<{ ok: boolean; error?: string }> {
  try {
    const doc = await db.kbDocument.findUnique({ where: { id: documentId } });
    if (!doc) return { ok: false, error: "document not found" };
    const chunks = await activeChunks(documentId, doc.version);
    const before = snapshotOf(doc, chunks);
    await archiveActiveChunks(documentId);
    const updated = await db.kbDocument.update({ where: { id: documentId }, data: { status: "ARCHIVED", updatedBy: actorId } });
    await recordChange({ documentId, action: "archive", before, after: snapshotOf(updated, []), actorId, reason });
    return { ok: true };
  } catch {
    return { ok: false, error: "Knowledge tables are not available in this database yet" };
  }
}

export async function markDocumentStale(documentId: string, actorId: string, reason = "review due"): Promise<{ ok: boolean; error?: string }> {
  try {
    const doc = await db.kbDocument.findUnique({ where: { id: documentId } });
    if (!doc) return { ok: false, error: "document not found" };
    if (doc.status === "STALE") return { ok: true };
    const chunks = await activeChunks(documentId, doc.version);
    const before = snapshotOf(doc, chunks);
    const updated = await db.kbDocument.update({ where: { id: documentId }, data: { status: "STALE", updatedBy: actorId } });
    await recordChange({ documentId, action: "stale", before, after: snapshotOf(updated, chunks), actorId, reason });
    return { ok: true };
  } catch {
    return { ok: false, error: "Knowledge tables are not available in this database yet" };
  }
}

export async function markOverdueDocumentsStale(actorId: string, reason = "review date passed"): Promise<{ ok: boolean; marked: number; error?: string }> {
  try {
    const now = new Date();
    const docs = await db.kbDocument.findMany({
      where: {
        status: "APPROVED",
        OR: [{ reviewAt: { lte: now } }, { expiresAt: { lte: now } }],
      },
      orderBy: { reviewAt: "asc" },
      take: 100,
      select: { id: true },
    });
    for (const doc of docs) await markDocumentStale(doc.id, actorId, reason);
    return { ok: true, marked: docs.length };
  } catch {
    return { ok: false, marked: 0, error: "Knowledge tables are not available in this database yet" };
  }
}

export async function rollbackDocument(
  documentId: string,
  version: number,
  actorId: string,
  reason = "admin rollback",
): Promise<{ ok: boolean; version?: number; error?: string }> {
  try {
    const doc = await db.kbDocument.findUnique({ where: { id: documentId } });
    if (!doc) return { ok: false, error: "document not found" };
    const changes = await db.kbChange.findMany({
      where: { documentId },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { afterJson: true },
    });
    let snapshot: KnowledgeSnapshot | null = null;
    for (const change of changes) {
      const parsed = parseSnapshot(change.afterJson);
      if (parsed && parsed.version === version && parsed.chunks.length > 0) {
        snapshot = parsed;
        break;
      }
    }
    if (!snapshot) return { ok: false, error: "version snapshot not found" };
    const before = snapshotOf(doc, await activeChunks(documentId, doc.version));
    await archiveActiveChunks(documentId);
    await writeChunks(documentId, snapshot.version, snapshot.chunks);
    const updated = await db.kbDocument.update({
      where: { id: documentId },
      data: {
        title: snapshot.title,
        scope: snapshot.scope,
        language: snapshot.language,
        sourceType: snapshot.sourceType,
        sourcePath: snapshot.sourcePath,
        sourceUrl: snapshot.sourceUrl,
        accessLevel: snapshot.accessLevel,
        effectiveAt: snapshot.effectiveAt ? new Date(snapshot.effectiveAt) : null,
        reviewAt: snapshot.reviewAt ? new Date(snapshot.reviewAt) : null,
        expiresAt: snapshot.expiresAt ? new Date(snapshot.expiresAt) : null,
        version: snapshot.version,
        status: "APPROVED",
        updatedBy: actorId,
      },
    });
    const after = snapshotOf(updated, snapshot.chunks);
    await recordChange({ documentId, action: "rollback", before, after, actorId, reason: `${reason} (v${version})` });
    return { ok: true, version: updated.version };
  } catch {
    return { ok: false, error: "Knowledge tables are not available in this database yet" };
  }
}

export async function importSeedDocuments(actorId: string): Promise<{ ok: boolean; imported: number; skipped: number; error?: string }> {
  let imported = 0;
  let skipped = 0;
  try {
    for (const seed of SEED_KNOWLEDGE_DOCUMENTS) {
      const existing = await db.kbDocument.findFirst({ where: { scope: seed.scope, sourcePath: seed.sourcePath }, select: { id: true } });
      if (existing) {
        skipped += 1;
        continue;
      }
      const result = await importDocument({
        title: seed.title,
        text: seed.text,
        scope: seed.scope,
        sourceType: "repo",
        sourcePath: seed.sourcePath,
        accessLevel: seed.accessLevel,
        actorId,
      });
      if (!result.ok) return { ok: false, imported, skipped, error: result.error };
      imported += 1;
    }
    return { ok: true, imported, skipped };
  } catch {
    return { ok: false, imported, skipped, error: "Knowledge tables are not available in this database yet" };
  }
}
