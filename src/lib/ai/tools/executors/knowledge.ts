/**
 * [INPUT]: depends on role-filtered Postgres knowledge search service
 * [OUTPUT]: exports knowledgeSearchExecutors for the knowledge_search read tool with source date and unavailable state
 * [POS]: tool executor layer; approved chunks only, role/access filter applied in SQL before ranking
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { knowledgeRoleForActor, searchApprovedKnowledge } from "@/features/knowledge-base";
import type { ExecutorMap } from "./types";

function queryOf(args: Record<string, unknown>): string {
  return typeof args.query === "string" ? args.query.trim().slice(0, 200) : "";
}

function limitOf(args: Record<string, unknown>): number {
  const value = typeof args.limit === "number" ? args.limit : Number(args.limit);
  return Number.isFinite(value) ? Math.max(1, Math.min(Math.trunc(value), 5)) : 5;
}

export const knowledgeSearchExecutors: ExecutorMap = {
  knowledge_search: async (args, ctx) => {
    const query = queryOf(args);
    if (query.length < 2) return { summary: "No verified guidance found — the query is too short.", data: { results: [], unavailable: false } };
    const role = ctx.role === "ADMIN" ? "ADMIN" : ctx.role === "AGENT" ? "AGENT" : "USER";
    const { results, unavailable } = await searchApprovedKnowledge(
      query,
      { role: knowledgeRoleForActor(role), userId: ctx.userId },
      limitOf(args),
    );
    if (unavailable) {
      return {
        summary: "Knowledge base is temporarily unavailable. Do not invent a policy; say knowledge is temporarily unavailable and answer only with clearly labelled general guidance or offer the next step.",
        data: { results: [], unavailable: true },
      };
    }
    if (results.length === 0) {
      return { summary: "No verified guidance matched this question. Do not invent a policy; say there is no verified source and offer the next step.", data: { results: [], unavailable: false } };
    }
    const summary = results
      .map((r, index) => `[S${index + 1}] ${r.title} v${r.version}${r.date ? ` (${r.date.slice(0, 10)})` : ""}: ${r.text.slice(0, 300)}`)
      .join("\n");
    return {
      summary: `Verified guidance found. Cite only these sources:\n${summary}`,
      data: { results: results.map((r, index) => ({ sourceNumber: index + 1, ...r })), unavailable: false },
    };
  },
};
