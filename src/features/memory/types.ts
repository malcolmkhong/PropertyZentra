/**
 * [INPUT]: type-only Prisma row types from @prisma/client; defines memory contracts shared by server services
 * [OUTPUT]: exports memory scope, service view, fact, proposal, write input, and Prisma row aliases
 * [POS]: type layer of src/features/memory; imported by read-memory, account APIs, and chat bridge
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { AiMemory, AiMemoryRevision } from "@prisma/client";

export type MemoryRow = AiMemory;
export type MemoryRevisionRow = AiMemoryRevision;

export type MemoryScopeType = "VISITOR" | "MEMBER" | "INVESTOR" | "AGENT" | "AGENCY" | "ADMIN_PERSONAL" | "PLATFORM_WORK";
export type MemoryAssistant = "VISITOR" | "MEMBER" | "AGENT" | "ADMIN";
export type MemoryAccessLevel = "private" | "agency" | "admin" | "platform";
export type MemoryActorType = "USER" | "AGENT" | "ADMIN" | "SYSTEM";
export type MemorySourceType = "user_explicit" | "user_edit" | "assistant_inferred" | "admin_explicit" | "import";
export type MemoryCategory = "fact" | "preference" | "habit" | "style" | "temporary";
export type MemoryStatus = "active" | "draft" | "superseded" | "deleted" | "expired";

export type MemoryScope = {
  scopeType: MemoryScopeType;
  scopeId: string | null;
  assistant: MemoryAssistant;
  namespace: string;
  accessLevel?: MemoryAccessLevel;
};

export type NormalizedMemoryScope = MemoryScope & {
  scopeId: string;
  accessLevel: MemoryAccessLevel;
};

export type MemoryFact = {
  id: string;
  key: string;
  value: string;
  category: MemoryCategory;
  sourceType: MemorySourceType;
  confidence: number;
  status: MemoryStatus;
  lastUsedAt: string | null;
  useCount: number;
  expiresAt: string | null;
  supersededAt?: string | null;
  supersededBy?: string | null;
  updatedAt: string;
  createdAt: string;
};

/** One fact a member can review; draft facts never reach chat memory. */
export type MemoryServiceView = MemoryFact & {
  scopeType: MemoryScopeType;
  scopeId: string | null;
  assistant: MemoryAssistant;
  namespace: string;
  accessLevel: MemoryAccessLevel;
  sourceChatId: string | null;
  sourceMessageId: string | null;
};

/** Chat-derived candidate. Stored as a draft until the member confirms it. */
export type MemoryProposalInput = {
  scope: MemoryScope;
  key: string;
  value: unknown;
  category?: MemoryCategory;
  confidence?: number;
  actorId?: string;
  chatSessionId?: string;
  sourceMessageId?: string;
};

export type MemoryWriteInput = {
  scope: MemoryScope;
  key: string;
  value: unknown;
  category?: MemoryCategory;
  sourceType?: MemorySourceType;
  confidence?: number;
  expiresAt?: Date | string | null;
  actorId?: string;
  reason?: string;
};

export type AiMemoryScope = MemoryScope;

/** Consolidation action proposed by extraction or deterministic fallback. */
export type MemoryCandidateAction = "ADD" | "UPDATE" | "MERGE" | "SUPERSEDE" | "NOOP";

/** Strict candidate schema produced by extraction; evidenceQuote must occur in source text. */
export type MemoryCandidate = {
  key: string;
  value: string;
  category: MemoryCategory;
  confidence: number;
  evidenceQuote: string;
  sourceMessageIds: string[];
  proposedAction: MemoryCandidateAction;
  reason: string;
};

export type ConsolidationOutcome = {
  action: MemoryCandidateAction | "REJECTED";
  key: string;
  memoryId?: string;
  supersededId?: string;
  revision?: number | null;
  reason: string;
};
