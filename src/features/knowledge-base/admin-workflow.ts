/**
 * [INPUT]: depends on KbDocument/KbChunk/KbChange tables
 * [OUTPUT]: exports importDocument() and publishDocument() admin services
 * [POS]: knowledge-base write layer; all writes are versioned and audited through KbChange
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import type { KnowledgeRole } from "@/features/knowledge-base";

function stores() {
  const candidate = db as unknown as { kbDocument?: any; kbChunk?: any; kbChange?: any };
  if (!candidate.kbDocument || !candidate.kbChunk || !candidate.kbChange) return null;
  return candidate;
}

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

export type ImportDocumentInput = {
  title: string;
  text: string;
  scope: KnowledgeRole | "ORG";
  language?: string;
  sourceType?: string;
  sourcePath?: string | null;
  sourceUrl?: string | null;
  accessLevel?: string;
  actorId: string;
};

export async function importDocument(input: ImportDocumentInput): Promise<{ ok: boolean; documentId?: string; chunks?: number; error?: string }> {
  const store = stores();
  if (!store) return { ok: false, error: "Knowledge tables are not available in this database yet" };
  if (input.title.trim().length < 2) return { ok: false, error: "title is required" };
  if (input.text.trim().length < 20) return { ok: false, error: "text must contain at least 20 characters" };
  const chunks = chunkText(input.text);
  if (chunks.length === 0) return { ok: false, error: "no chunks could be created" };
  try {
    const doc = await store.kbDocument.create({
    data: {
      scope: input.scope,
      title: input.title.trim(),
      sourceType: input.sourceType ?? "manual",
      sourcePath: input.sourcePath ?? null,
      sourceUrl: input.sourceUrl ?? null,
      status: "DRAFT",
      version: 1,
      language: input.language ?? "en",
      accessLevel: input.accessLevel ?? "role",
      createdBy: input.actorId,
      updatedBy: input.actorId,
    },
  });
  for (const [index, text] of chunks.entries()) {
    await store.kbChunk.create({
      data: {
        documentId: doc.id,
        documentVersion: 1,
        ordinal: index,
        text,
        tokenCount: Math.ceil(text.length / 4),
        contentHash: `sha256:${Buffer.from(text).toString("hex").slice(0, 32)}`,
        status: "active",
      },
    });
  }
  await store.kbChange.create({
    data: { documentId: doc.id, action: "create", afterJson: JSON.stringify({ title: doc.title, chunks: chunks.length }), actorId: input.actorId, reason: "admin import" },
  });
  return { ok: true, documentId: doc.id, chunks: chunks.length };
  } catch {
    return { ok: false, error: "Knowledge tables are not available in this database yet" };
  }
}

export async function publishDocument(documentId: string, actorId: string, reason = "admin publish"): Promise<{ ok: boolean; error?: string }> {
  const store = stores();
  if (!store) return { ok: false, error: "Knowledge tables are not available in this database yet" };
  try {
    const doc = await store.kbDocument.findUnique({ where: { id: documentId } });
    if (!doc) return { ok: false, error: "document not found" };
    await store.kbDocument.update({ where: { id: documentId }, data: { status: "APPROVED", updatedBy: actorId } });
    await store.kbChange.create({
      data: { documentId, action: "publish", beforeJson: JSON.stringify({ status: doc.status, version: doc.version }), afterJson: JSON.stringify({ status: "APPROVED", version: doc.version }), actorId, reason },
    });
    return { ok: true };
  } catch {
    return { ok: false, error: "Knowledge tables are not available in this database yet" };
  }
}
