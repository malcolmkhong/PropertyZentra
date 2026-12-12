/**
 * [INPUT]: no runtime dependencies; defines memory contracts shared by server services
 * [OUTPUT]: exports memory scope, fact, and write input types
 * [POS]: type layer of src/features/memory; imported by read-memory and future API routes
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

export type MemoryScopeType = "VISITOR" | "MEMBER" | "INVESTOR" | "AGENT" | "AGENCY" | "ADMIN_PERSONAL" | "PLATFORM_WORK";
export type MemoryAssistant = "VISITOR" | "MEMBER" | "AGENT" | "ADMIN";
export type MemoryAccessLevel = "private" | "agency" | "admin" | "platform";
export type MemorySourceType = "user_explicit" | "user_edit" | "assistant_inferred" | "admin_explicit" | "import";
export type MemoryCategory = "fact" | "preference" | "habit" | "style" | "temporary";
export type MemoryStatus = "active" | "superseded" | "deleted" | "expired";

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
  updatedAt: string;
};

export type MemoryWriteInput = {
  scope: MemoryScope;
  key: string;
  value: unknown;
  category?: MemoryCategory;
  sourceType?: MemorySourceType;
  confidence?: number;
};

export type AiMemoryScope = MemoryScope;
