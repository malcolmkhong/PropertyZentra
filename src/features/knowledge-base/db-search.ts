/**
 * [INPUT]: depends on Prisma `db` and parameterized Postgres full-text queries over KbDocument/KbChunk; reads KnowledgeScope and RankedKnowledgeChunk contracts
 * [OUTPUT]: exports knowledgeRoleForActor(), searchApprovedKnowledge() and listAccessibleKnowledge() with role-filtered SQL before ranking
 * [POS]: database retrieval layer of src/features/knowledge-base; approved, unexpired, role-permitted chunks only; fails soft when tables are unavailable
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import type { KnowledgeScope, KnowledgeRole } from "./types";
import type { RankedKnowledgeChunk } from "./search";

type SearchRow = {
  id: string;
  documentId: string;
  title: string;
  text: string;
  sourcePath: string | null;
  sourceUrl: string | null;
  version: number;
  scope: string;
  effectiveAt: Date | string | null;
  updatedAt: Date | string | null;
  score: number | null;
};

type DocumentRow = {
  id: string;
  title: string;
  scope: string;
  version: number;
  accessLevel: string;
  language: string;
  sourcePath: string | null;
  sourceUrl: string | null;
  effectiveAt: Date | string | null;
  updatedAt: Date | string | null;
};

export type KnowledgeDocumentSummary = {
  id: string;
  title: string;
  scope: string;
  version: number;
  accessLevel: string;
  language: string;
  sourcePath: string | null;
  sourceUrl: string | null;
  date: string | null;
};

/** Tool actor role to the KB role vocabulary; member assistant runs as USER -> MEMBER. */
export function knowledgeRoleForActor(role: "ADMIN" | "AGENT" | "USER"): KnowledgeRole {
  return role === "ADMIN" ? "ADMIN" : role === "AGENT" ? "AGENT" : "MEMBER";
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

/** Role/access predicate applied in SQL before any ranking; free-text or client scope is never trusted. */
function accessSql(scope: KnowledgeScope): Prisma.Sql {
  const role = scope.role;
  const parts: Prisma.Sql[] = [
    Prisma.sql`d."accessLevel" = 'public'`,
    Prisma.sql`(d."accessLevel" = 'admin' AND ${role} = 'ADMIN')`,
    Prisma.sql`(d."accessLevel" = 'role' AND (d.scope = ${role} OR d.scope = 'ORG'))`,
  ];
  if (scope.userId) parts.push(Prisma.sql`(d."accessLevel" = 'private' AND d."ownerId" = ${scope.userId})`);
  return Prisma.sql`(${Prisma.join(parts, " OR ")})`;
}

/** Approved documents whose effective window is open and whose review/expiry dates have not passed. */
const LIVE_DOCUMENT_SQL = Prisma.sql`
  d.status = 'APPROVED'
  AND (d."effectiveAt" IS NULL OR d."effectiveAt" <= now())
  AND (d."expiresAt" IS NULL OR d."expiresAt" > now())
  AND (d."reviewAt" IS NULL OR d."reviewAt" > now())
`;

/** Postgres full-text search over approved role-filtered chunks; lexical ILIKE fallback for partial terms. */
export async function searchApprovedKnowledge(
  query: string,
  scope: KnowledgeScope,
  limit = 5,
): Promise<{ results: RankedKnowledgeChunk[]; unavailable: boolean }> {
  const trimmed = query.trim().slice(0, 200);
  if (trimmed.length < 2) return { results: [], unavailable: false };
  const bounded = Math.max(1, Math.min(Math.trunc(limit), 5));
  const pattern = `%${trimmed}%`;
  try {
    const rows = await db.$queryRaw<SearchRow[]>(Prisma.sql`
      SELECT c.id, c."documentId", d.title, c.text, d."sourcePath", d."sourceUrl", d.version, d.scope,
             d."effectiveAt", d."updatedAt",
             ts_rank_cd(
               to_tsvector('simple', coalesce(d.title, '') || ' ' || c.text),
               plainto_tsquery('simple', ${trimmed})
             ) AS score
      FROM "KbChunk" c
      JOIN "KbDocument" d ON d.id = c."documentId"
      WHERE c.status = 'active'
        AND c."documentVersion" = d.version
        AND ${LIVE_DOCUMENT_SQL}
        AND ${accessSql(scope)}
        AND (
          to_tsvector('simple', coalesce(d.title, '') || ' ' || c.text) @@ plainto_tsquery('simple', ${trimmed})
          OR coalesce(d.title, '') ILIKE ${pattern}
          OR c.text ILIKE ${pattern}
        )
      ORDER BY score DESC, d."updatedAt" DESC
      LIMIT ${bounded}
    `);
    return {
      results: rows.map((row) => ({
        id: row.id,
        documentId: row.documentId,
        title: row.title,
        text: row.text,
        sourcePath: row.sourcePath ?? null,
        sourceUrl: row.sourceUrl ?? null,
        version: row.version,
        scope: row.scope,
        date: toIso(row.effectiveAt ?? row.updatedAt),
        score: Number(row.score ?? 0),
      })),
      unavailable: false,
    };
  } catch {
    return { results: [], unavailable: true };
  }
}

/** Approved documents a role may see, for the context-panel knowledge tab; never returns chunk text. */
export async function listAccessibleKnowledge(
  scope: KnowledgeScope,
  limit = 20,
): Promise<{ documents: KnowledgeDocumentSummary[]; unavailable: boolean }> {
  const bounded = Math.max(1, Math.min(Math.trunc(limit), 50));
  try {
    const rows = await db.$queryRaw<DocumentRow[]>(Prisma.sql`
      SELECT d.id, d.title, d.scope, d.version, d."accessLevel", d.language,
             d."sourcePath", d."sourceUrl", d."effectiveAt", d."updatedAt"
      FROM "KbDocument" d
      WHERE ${LIVE_DOCUMENT_SQL}
        AND ${accessSql(scope)}
        AND EXISTS (
          SELECT 1 FROM "KbChunk" c
          WHERE c."documentId" = d.id
            AND c.status = 'active'
            AND c."documentVersion" = d.version
        )
      ORDER BY d."updatedAt" DESC
      LIMIT ${bounded}
    `);
    return {
      documents: rows.map((row) => ({
        id: row.id,
        title: row.title,
        scope: row.scope,
        version: row.version,
        accessLevel: row.accessLevel,
        language: row.language,
        sourcePath: row.sourcePath ?? null,
        sourceUrl: row.sourceUrl ?? null,
        date: toIso(row.effectiveAt ?? row.updatedAt),
      })),
      unavailable: false,
    };
  } catch {
    return { documents: [], unavailable: true };
  }
}
