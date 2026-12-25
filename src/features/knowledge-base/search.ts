/**
 * [INPUT]: depends on Scope types from ./types; Prisma is not required for pure filtering
 * [OUTPUT]: exports searchKnowledge() and rankChunks()
 * [POS]: role-isolated knowledge retrieval service; returns approved chunks only
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { KnowledgeScope, KnowledgeSource } from "./types";

export type KnowledgeSearchInput = {
  query: string;
  scope: KnowledgeScope;
  limit?: number;
};

export type RankedKnowledgeChunk = {
  id: string;
  documentId: string;
  title: string;
  text: string;
  sourcePath: string | null;
  sourceUrl: string | null;
  version: number;
  scope: string;
  date: string | null;
  score: number;
};

const STOP_WORDS = new Set(["the", "a", "an", "and", "or", "to", "of", "in", "on", "for", "is", "are", "what", "how"]);

function terms(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((part) => part.length > 1 && !STOP_WORDS.has(part));
}

export function rankChunks(sources: KnowledgeSource[], input: KnowledgeSearchInput): RankedKnowledgeChunk[] {
  const wanted = terms(input.query);
  if (wanted.length === 0) return [];
  const limit = Math.max(1, Math.min(input.limit ?? 5, 5));
  const allowed = sources.filter((source) => {
    if (source.status !== "APPROVED") return false;
    if (source.accessLevel === "private") return source.ownerId === input.scope.userId;
    if (source.accessLevel === "admin") return input.scope.role === "ADMIN";
    if (source.accessLevel === "org") return Boolean(input.scope.agencyId && source.agencyId === input.scope.agencyId);
    return source.scope === input.scope.role || source.scope === "ORG";
  });
  const ranked: RankedKnowledgeChunk[] = [];
  for (const source of allowed) {
    for (const chunk of source.chunks) {
      const haystack = `${source.title}\n${chunk.text}`.toLowerCase();
      const score = wanted.reduce((sum, term) => sum + (haystack.includes(term) ? 1 : 0), 0);
      if (score === 0) continue;
      ranked.push({
        id: chunk.id,
        documentId: source.id,
        title: source.title,
        text: chunk.text,
        sourcePath: source.sourcePath ?? null,
        sourceUrl: source.sourceUrl ?? null,
        version: source.version,
        scope: source.scope,
        date: source.effectiveAt ?? null,
        score,
      });
    }
  }
  return ranked.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Pure lexical ranking kept for contract tests and offline fallbacks; runtime search uses db-search.ts. */
export async function searchKnowledge(sources: KnowledgeSource[], input: KnowledgeSearchInput): Promise<RankedKnowledgeChunk[]> {
  return rankChunks(sources, input);
}
