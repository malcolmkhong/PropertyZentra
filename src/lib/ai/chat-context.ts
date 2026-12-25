/**
 * [INPUT]: no runtime services; defines reply-meta context and knowledge citation contracts shared by engine, API and dock
 * [OUTPUT]: exports ChatKnowledgeSource, ChatKnowledgeMeta, ChatContextMeta and estimatePromptTokens()
 * [POS]: pure contract layer of src/lib/ai; chat-engine and chat-turn write these shapes into reply meta, dock and context panel read them
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

export type ChatKnowledgeSource = {
  sourceNumber: number;
  title: string;
  version: number;
  scope: string | null;
  date: string | null;
  sourcePath: string | null;
  sourceUrl: string | null;
};

/** Citation metadata stored in reply meta for knowledge_search results (no chunk text). */
export type ChatKnowledgeMeta = {
  sources: ChatKnowledgeSource[];
  unavailable: boolean;
  queries: number;
};

/** Stored context token split and retrieval failure flags for reply meta.contextMeta and the usage context tab. */
export type ChatContextMeta = {
  systemTokens: number;
  historyTokens: number;
  memoryTokens: number;
  knowledgeTokens: number;
  toolsTokens: number;
  promptTokens: number;
  cachedTokens: number;
  summaryUsed: boolean;
  memoryUnavailable: boolean;
  knowledgeUnavailable: boolean;
  summaryUnavailable: boolean;
};

/** Shared char-based token estimate for context panels; provider usage remains authoritative. */
export function estimatePromptTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return Math.ceil(trimmed.length / 4);
}
