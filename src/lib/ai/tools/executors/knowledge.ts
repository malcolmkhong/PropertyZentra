/**
 * [INPUT]: depends on KbDocument/KbChunk tables and role-isolated knowledge search
 * [OUTPUT]: exports knowledgeSearchExecutors for the knowledge_search read tool
 * [POS]: tool executor layer; approved chunks only, role filter before ranking
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import { searchKnowledge, type KnowledgeRole, type KnowledgeSource } from "@/features/knowledge-base";
import type { ExecutorMap } from "./types";

function knowledgeRole(role: "ADMIN" | "AGENT" | "USER"): KnowledgeRole {
  return role === "ADMIN" ? "ADMIN" : role === "AGENT" ? "AGENT" : "MEMBER";
}

function queryOf(args: Record<string, unknown>): string {
  return typeof args.query === "string" ? args.query.trim().slice(0, 200) : "";
}

function limitOf(args: Record<string, unknown>): number {
  const value = typeof args.limit === "number" ? args.limit : Number(args.limit);
  return Number.isFinite(value) ? Math.max(1, Math.min(Math.trunc(value), 5)) : 5;
}

async function approvedSources(): Promise<KnowledgeSource[]> {
  const docs = (db as unknown as { kbDocument?: any }).kbDocument;
  const chunks = (db as unknown as { kbChunk?: any }).kbChunk;
  if (!docs || !chunks) return [];
  try {
    const rows = await docs.findMany({ where: { status: "APPROVED" }, take: 100 });
  if (rows.length === 0) return [];
  const chunkRows = await chunks.findMany({
    where: { documentId: { in: rows.map((row: any) => row.id) }, status: "active" },
    orderBy: { ordinal: "asc" },
    take: 1000,
  });
  const byDocument = new Map<string, KnowledgeSource["chunks"]>();
  for (const row of chunkRows) {
    const list = byDocument.get(row.documentId) ?? [];
    list.push({ id: row.id, ordinal: row.ordinal, text: row.text, tokenCount: row.tokenCount });
    byDocument.set(row.documentId, list);
  }
  return rows.map((row: any) => ({
    id: row.id,
    scope: row.scope === "ORG" ? "ORG" : knowledgeRole(row.scope),
    title: row.title,
    status: "APPROVED",
    version: row.version,
    language: row.language,
    accessLevel: row.accessLevel,
    ownerId: row.ownerId,
    agencyId: row.agencyId,
    sourcePath: row.sourcePath,
    sourceUrl: row.sourceUrl,
    chunks: byDocument.get(row.id) ?? [],
  }));
  } catch {
    // Phase 0 schema is not migrated yet: no verified KB is better than a failed chat turn.
    return [];
  }
}

function knowledgeRoleOfScope(value: string): KnowledgeRole | "ORG" {
  if (value === "ORG") return "ORG";
  return value === "ADMIN" || value === "AGENT" || value === "INVESTOR" ? value : "MEMBER";
}

export const knowledgeSearchExecutors: ExecutorMap = {
  knowledge_search: async (args, ctx) => {
    const query = queryOf(args);
    if (query.length < 2) return { summary: "No verified guidance found — the query is too short.", data: { results: [] } };
    const sources = (await approvedSources()).map((source) => ({ ...source, scope: knowledgeRoleOfScope(String(source.scope)) }));
    const results = await searchKnowledge(sources, {
      query,
      scope: { role: knowledgeRole(ctx.role), userId: ctx.userId },
      limit: limitOf(args),
    });
    if (results.length === 0) {
      return { summary: "No verified guidance matched this question. Do not invent a policy; say there is no verified source and offer the next step.", data: { results: [] } };
    }
    const summary = results
      .map((r, index) => `[S${index + 1}] ${r.title} v${r.version}: ${r.text.slice(0, 300)}`)
      .join("\n");
    return {
      summary: `Verified guidance found. Cite only these sources:\n${summary}`,
      data: { results: results.map((r, index) => ({ sourceNumber: index + 1, ...r })) },
    };
  },
};
