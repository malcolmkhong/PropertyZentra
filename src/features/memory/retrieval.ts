/**
 * [INPUT]: depends on Prisma `db` from @/lib/core/db, scope helpers from ./permissions, and active-row mapping from ./read-memory
 * [OUTPUT]: exports retrieveMemory(), lookupMemory(), scoring helpers and retrieval result contracts
 * [POS]: query-aware retrieval layer of src/features/memory; produces core and relevant prompt lines within the token budget
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import type { MemoryFact, MemoryScope, NormalizedMemoryScope } from "./types";
import { AGENCY_WORK, normalizeScope } from "./permissions";
import { activeWhere, memoryDisplayValue, toMemoryFact } from "./read-memory";

export type MemoryRetrievalLayer = "core" | "relevant";

export type RetrievedMemory = {
  fact: MemoryFact;
  scope: NormalizedMemoryScope;
  layer: MemoryRetrievalLayer;
  score: number;
};

export type MemoryRetrievalResult = {
  items: RetrievedMemory[];
  lines: string[];
  totalTokens: number;
};

export type MemoryLookupItem = {
  fact: MemoryFact;
  scope: NormalizedMemoryScope;
  score: number;
};

const CORE_USE_THRESHOLD = 2;
const CORE_LAYER_LIMIT = 2;
const MAX_SCOPE_ROWS = 200;
const LOOKUP_LIMIT_DEFAULT = 20;

/** Words too common to indicate what the current message is about. */
const QUERY_STOP_WORDS = new Set([
  "a", "an", "and", "are", "about", "can", "could", "do", "for", "from", "give", "have", "help", "how",
  "i", "in", "is", "it", "looking", "me", "my", "near", "need", "of", "on", "or", "please", "show",
  "tell", "that", "the", "this", "to", "want", "what", "where", "which", "with", "would", "you", "your",
]);

const CATEGORY_PRIORITY: Record<MemoryFact["category"], number> = {
  preference: 1,
  habit: 0.8,
  fact: 0.7,
  style: 0.5,
  temporary: 0.2,
};

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 2 && !QUERY_STOP_WORDS.has(token));
}

function scopeKey(scope: NormalizedMemoryScope): string {
  return `${scope.scopeType}:${scope.scopeId}:${scope.assistant}:${scope.namespace}`;
}

function uniqueScopes(scopes: readonly MemoryScope[]): NormalizedMemoryScope[] {
  const seen = new Set<string>();
  const result: NormalizedMemoryScope[] = [];
  for (const scope of scopes) {
    const normalized = normalizeScope(scope);
    const key = scopeKey(normalized);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(normalized);
  }
  return result;
}

/** Score how well a fact's key and display value match the current message. */
export function lexicalMemoryScore(fact: MemoryFact, queryTokens: readonly string[]): number {
  if (queryTokens.length === 0) return 0;
  const haystack = tokenize(`${fact.key} ${memoryDisplayValue(fact.value)}`);
  const uniqueHaystack = new Set(haystack);
  let matched = 0;
  for (const token of new Set(queryTokens)) {
    if (uniqueHaystack.has(token)) matched += 1;
  }
  const overlap = matched / new Set(queryTokens).size;
  const keyBonus = fact.key.toLowerCase().split(/[._-]/).some((part) => part.length >= 3 && queryTokens.includes(part)) ? 0.15 : 0;
  return clamp01(overlap * 0.85 + keyBonus);
}

/** Relevance blend: lexical match, confidence, recency, usage and category priority. */
export function scoreMemoryFact(fact: MemoryFact, queryTokens: readonly string[], now = new Date()): number {
  const lexical = queryTokens.length === 0 ? 0.5 : lexicalMemoryScore(fact, queryTokens);
  const updatedMs = Date.parse(fact.updatedAt);
  const ageDays = Number.isFinite(updatedMs) ? Math.max(0, (now.getTime() - updatedMs) / (24 * 60 * 60 * 1000)) : 365;
  const recency = 1 / (1 + ageDays / 30);
  const usage = Math.min(1, fact.useCount / 5);
  const category = CATEGORY_PRIORITY[fact.category] ?? 0.5;
  return lexical * 0.45 + clamp01(fact.confidence) * 0.15 + recency * 0.15 + usage * 0.1 + category * 0.15;
}

async function loadActiveFacts(scopes: readonly NormalizedMemoryScope[], now: Date): Promise<{ fact: MemoryFact; scope: NormalizedMemoryScope }[]> {
  const rows = db.aiMemory;
  if (!rows) return [];
  const results: { fact: MemoryFact; scope: NormalizedMemoryScope }[] = [];
  for (const scope of scopes) {
    const records = await rows.findMany({
      where: {
        scopeType: scope.scopeType,
        scopeId: scope.scopeId,
        assistant: scope.assistant,
        namespace: scope.namespace,
        ...activeWhere(now),
      },
      orderBy: [{ confidence: "desc" }, { useCount: "desc" }, { lastUsedAt: "desc" }, { updatedAt: "desc" }],
      take: MAX_SCOPE_ROWS,
    });
    for (const record of records) {
      results.push({ fact: toMemoryFact(record), scope });
    }
  }
  return results;
}

function promptLine(item: RetrievedMemory, multipleScopes: boolean): string {
  const label = multipleScopes ? (item.scope.namespace === AGENCY_WORK ? "[agency shared] " : "[private] ") : "";
  return `${label}- ${item.fact.key}: ${memoryDisplayValue(item.fact.value)}`;
}

/**
 * Three-layer read for chat prompts: layer 1 is the small pinned set of frequently used facts,
 * layer 2 is facts matching the current message, and layer 3 is `lookupMemory()` on demand.
 * The combined prompt lines always stay inside `tokenCap`.
 */
export async function retrieveMemory(input: {
  scopes: readonly MemoryScope[];
  query?: string;
  tokenCap?: number;
  now?: Date;
}): Promise<MemoryRetrievalResult> {
  const scopes = uniqueScopes(input.scopes);
  if (scopes.length === 0) return { items: [], lines: [], totalTokens: 0 };
  const now = input.now ?? new Date();
  const queryTokens = tokenize(input.query ?? "");
  const tokenCap = Math.max(1, input.tokenCap ?? 800);
  const rows = await loadActiveFacts(scopes, now);

  const scored = rows.map((entry) => ({ ...entry, score: scoreMemoryFact(entry.fact, queryTokens, now) }));
  const core = scored
    .filter((entry) => entry.fact.useCount >= CORE_USE_THRESHOLD)
    .sort((a, b) => b.score - a.score)
    .slice(0, CORE_LAYER_LIMIT);
  const coreIds = new Set(core.map((entry) => entry.fact.id));
  const relevant = scored
    .filter((entry) => !coreIds.has(entry.fact.id))
    .filter((entry) => (queryTokens.length === 0 ? true : lexicalMemoryScore(entry.fact, queryTokens) > 0))
    .sort((a, b) => b.score - a.score);

  const selected: RetrievedMemory[] = [];
  const multipleScopes = scopes.length > 1;
  let totalTokens = 0;
  const pushWithinBudget = (entry: { fact: MemoryFact; scope: NormalizedMemoryScope; score: number }, layer: MemoryRetrievalLayer) => {
    const item: RetrievedMemory = { ...entry, layer };
    const line = promptLine(item, multipleScopes);
    const cost = Math.ceil(line.length / 4);
    if (cost > tokenCap - totalTokens) return;
    selected.push(item);
    totalTokens += cost;
  };
  for (const entry of core) pushWithinBudget(entry, "core");
  for (const entry of relevant) {
    if (selected.length >= 12) break;
    pushWithinBudget(entry, "relevant");
  }
  return { items: selected, lines: selected.map((item) => promptLine(item, multipleScopes)), totalTokens };
}

/**
 * Layer 3: optional read-only lookup for one explicit query, uncapped by the prompt budget.
 * This service never writes usage counters or audit rows; callers decide presentation.
 */
export async function lookupMemory(input: {
  scopes: readonly MemoryScope[];
  query?: string;
  limit?: number;
  now?: Date;
}): Promise<MemoryLookupItem[]> {
  const scopes = uniqueScopes(input.scopes);
  if (scopes.length === 0) return [];
  const now = input.now ?? new Date();
  const queryTokens = tokenize(input.query ?? "");
  const limit = Math.max(1, Math.min(50, input.limit ?? LOOKUP_LIMIT_DEFAULT));
  const rows = await loadActiveFacts(scopes, now);
  return rows
    .map((entry) => ({ ...entry, score: scoreMemoryFact(entry.fact, queryTokens, now) }))
    .filter((entry) => (queryTokens.length === 0 ? true : lexicalMemoryScore(entry.fact, queryTokens) > 0))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
