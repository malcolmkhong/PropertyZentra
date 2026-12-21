/**
 * [INPUT]: depends on memory types from ./types and strict screening from @/lib/ai/prompt-safety
 * [OUTPUT]: exports candidate constants, sanitizeMemoryKey() and validateMemoryCandidate()
 * [POS]: strict schema boundary for extracted memory candidates; rejects malformed, ungrounded or injected candidates before consolidation
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { inspectUntrustedInput } from "@/lib/ai/prompt-safety";
import type { MemoryCandidate, MemoryCandidateAction, MemoryCategory } from "./types";

export const MEMORY_CANDIDATE_LIMIT = 5;
export const MEMORY_CATEGORIES: readonly MemoryCategory[] = ["fact", "preference", "habit", "style", "temporary"];
export const MEMORY_CANDIDATE_ACTIONS: readonly MemoryCandidateAction[] = ["ADD", "UPDATE", "MERGE", "SUPERSEDE", "NOOP"];
export const MEMORY_KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9 ._-]{1,79}$/;

/** Turn a display phrase into a stable, key-safe slug with a namespace prefix. */
export function sanitizeMemoryKey(raw: string, prefix = "home_search"): string {
  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  const key = `${prefix}.${slug || "fact"}`;
  return MEMORY_KEY_PATTERN.test(key) ? key : `${prefix}.fact`;
}

type ValidationResult = { ok: true; candidate: MemoryCandidate } | { ok: false; reason: string };

/** Validate one candidate against the strict schema, screening, allowed message ids and grounding quote. */
export function validateMemoryCandidate(
  raw: unknown,
  allowedMessageIds: readonly string[],
  sourceText?: { userText: string; assistantText: string },
): ValidationResult {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, reason: "Candidate must be an object." };
  const item = raw as Record<string, unknown>;
  const key = typeof item.key === "string" ? item.key.trim() : "";
  const value = typeof item.value === "string" ? item.value.trim() : "";
  const category = typeof item.category === "string" ? item.category : "";
  const confidence = typeof item.confidence === "number" && Number.isFinite(item.confidence) ? item.confidence : NaN;
  const evidenceQuote = typeof item.evidenceQuote === "string" ? item.evidenceQuote.trim() : "";
  const reason = typeof item.reason === "string" ? item.reason.trim() : "";
  const proposedAction = typeof item.proposedAction === "string" ? item.proposedAction : "";
  const sourceMessageIds = Array.isArray(item.sourceMessageIds)
    ? item.sourceMessageIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0).map((id) => id.trim())
    : [];
  if (!MEMORY_KEY_PATTERN.test(key)) return { ok: false, reason: "Candidate key is invalid." };
  if (!value || value.length > 2000) return { ok: false, reason: "Candidate value must be 1–2000 characters." };
  if (!MEMORY_CATEGORIES.includes(category as MemoryCategory)) return { ok: false, reason: "Candidate category is invalid." };
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) return { ok: false, reason: "Candidate confidence must be between 0 and 1." };
  if (!MEMORY_CANDIDATE_ACTIONS.includes(proposedAction as MemoryCandidateAction)) return { ok: false, reason: "Candidate action is invalid." };
  if (evidenceQuote.length < 3 || evidenceQuote.length > 500) return { ok: false, reason: "Candidate evidence quote must be 3–500 characters." };
  if (reason.length < 3 || reason.length > 300) return { ok: false, reason: "Candidate reason must be 3–300 characters." };
  if (sourceMessageIds.length === 0 || sourceMessageIds.length > 3) return { ok: false, reason: "Candidate must cite 1–3 source messages." };
  if (allowedMessageIds.length > 0 && sourceMessageIds.some((id) => !allowedMessageIds.includes(id))) {
    return { ok: false, reason: "Candidate cited an unknown source message." };
  }
  const screenedValue = inspectUntrustedInput("memory", value, 2000, { strict: true });
  if (!screenedValue.ok) return { ok: false, reason: screenedValue.reason };
  const screenedQuote = inspectUntrustedInput("memory", evidenceQuote, 500, { strict: true });
  if (!screenedQuote.ok) return { ok: false, reason: screenedQuote.reason };
  const screenedReason = inspectUntrustedInput("memory", reason, 300, { strict: true });
  if (!screenedReason.ok) return { ok: false, reason: screenedReason.reason };
  if (sourceText) {
    const quoted = screenedQuote.text.trim();
    if (!sourceText.userText.includes(quoted) && !sourceText.assistantText.includes(quoted)) {
      return { ok: false, reason: "Candidate evidence quote is not grounded in the conversation." };
    }
  }
  return {
    ok: true,
    candidate: {
      key,
      value: screenedValue.text,
      category: category as MemoryCategory,
      confidence,
      evidenceQuote: screenedQuote.text,
      sourceMessageIds: [...new Set(sourceMessageIds)],
      proposedAction: proposedAction as MemoryCandidateAction,
      reason: screenedReason.text,
    },
  };
}
