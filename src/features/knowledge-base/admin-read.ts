/**
 * [INPUT]: depends on Prisma KbDocument/KbChunk/KbChange reads, admin-workflow snapshot parser and db-search test search
 * [OUTPUT]: exports listDocuments(), getDocumentDetail() and searchKnowledgeTest() for the admin knowledge screen
 * [POS]: bounded admin read layer of src/features/knowledge-base; never mutates rows and never returns more than 100 versions or 200 documents
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import { searchApprovedKnowledge } from "./db-search";
import { parseSnapshot, type KnowledgeAdminDocument } from "./admin-workflow";
import type { KnowledgeRole } from "./types";

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

export async function listDocuments(filters: {
  search?: string; status?: string; scope?: string; limit?: number; offset?: number;
} = {}): Promise<{ documents: KnowledgeAdminDocument[]; total: number; limit: number; offset: number }> {
  const limit = Math.max(1, Math.min(filters.limit ?? 25, 200));
  const offset = Math.max(0, Math.floor(filters.offset ?? 0));
  try {
    const where = {
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.scope ? { scope: filters.scope } : {}),
      ...(filters.search?.trim() ? { title: { contains: filters.search.trim(), mode: "insensitive" as const } } : {}),
    };
    const [rows, total] = await Promise.all([
      db.kbDocument.findMany({ where, orderBy: { updatedAt: "desc" }, skip: offset, take: limit }),
      db.kbDocument.count({ where }),
    ]);
    const counts = rows.length > 0
      ? await db.kbChunk.groupBy({
          by: ["documentId"],
          where: { documentId: { in: rows.map((row) => row.id) }, status: "active" },
          _count: { _all: true },
        })
      : [];
    const countByDoc = new Map(counts.map((row) => [row.documentId, row._count._all]));
    const now = Date.now();
    return {
      documents: rows.map((doc) => ({
        id: doc.id,
        title: doc.title,
        scope: doc.scope,
        version: doc.version,
        accessLevel: doc.accessLevel,
        language: doc.language,
        sourcePath: doc.sourcePath,
        sourceUrl: doc.sourceUrl,
        date: iso(doc.effectiveAt ?? doc.updatedAt),
        status: doc.status,
        ownerId: doc.ownerId,
        reviewAt: iso(doc.reviewAt),
        expiresAt: iso(doc.expiresAt),
        updatedAt: doc.updatedAt.toISOString(),
        chunkCount: countByDoc.get(doc.id) ?? 0,
        reviewDue: Boolean((doc.reviewAt && doc.reviewAt.getTime() <= now) || (doc.expiresAt && doc.expiresAt.getTime() <= now)),
      })),
      total,
      limit,
      offset,
    };
  } catch {
    return { documents: [], total: 0, limit, offset };
  }
}

export async function getDocumentDetail(documentId: string): Promise<{
  ok: boolean;
  document?: KnowledgeAdminDocument;
  chunks?: Array<{ ordinal: number; text: string; tokenCount: number }>;
  versions?: Array<{ version: number; action: string; createdAt: string; actorId: string; reason: string | null }>;
  error?: string;
}> {
  try {
    const doc = await db.kbDocument.findUnique({ where: { id: documentId } });
    if (!doc) return { ok: false, error: "document not found" };
    const [chunks, changes] = await Promise.all([
      db.kbChunk.findMany({
        where: { documentId, documentVersion: doc.version, status: "active" },
        orderBy: { ordinal: "asc" },
        select: { ordinal: true, text: true, tokenCount: true },
      }),
      db.kbChange.findMany({
        where: { documentId },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: { action: true, afterJson: true, createdAt: true, actorId: true, reason: true },
      }),
    ]);
    const now = Date.now();
    const versions: Array<{ version: number; action: string; createdAt: string; actorId: string; reason: string | null }> = [];
    const seen = new Set<number>();
    for (const change of changes) {
      const snapshot = parseSnapshot(change.afterJson);
      if (!snapshot || seen.has(snapshot.version)) continue;
      seen.add(snapshot.version);
      versions.push({ version: snapshot.version, action: change.action, createdAt: change.createdAt.toISOString(), actorId: change.actorId, reason: change.reason });
    }
    return {
      ok: true,
      document: {
        id: doc.id,
        title: doc.title,
        scope: doc.scope,
        version: doc.version,
        accessLevel: doc.accessLevel,
        language: doc.language,
        sourcePath: doc.sourcePath,
        sourceUrl: doc.sourceUrl,
        date: iso(doc.effectiveAt ?? doc.updatedAt),
        status: doc.status,
        ownerId: doc.ownerId,
        reviewAt: iso(doc.reviewAt),
        expiresAt: iso(doc.expiresAt),
        updatedAt: doc.updatedAt.toISOString(),
        chunkCount: chunks.length,
        reviewDue: Boolean((doc.reviewAt && doc.reviewAt.getTime() <= now) || (doc.expiresAt && doc.expiresAt.getTime() <= now)),
      },
      chunks: chunks.map((chunk) => ({ ordinal: chunk.ordinal, text: chunk.text, tokenCount: chunk.tokenCount })),
      versions,
    };
  } catch {
    return { ok: false, error: "Knowledge tables are not available in this database yet" };
  }
}

export async function searchKnowledgeTest(query: string, role: KnowledgeRole) {
  return searchApprovedKnowledge(query, { role }, 5);
}

