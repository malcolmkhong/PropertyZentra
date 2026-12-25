/**
 * [INPUT]: no runtime dependencies; defines knowledge contracts shared by services
 * [OUTPUT]: exports KnowledgeScope, KnowledgeChunk and KnowledgeSource types
 * [POS]: type layer of src/features/knowledge-base
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

export type KnowledgeRole = "MEMBER" | "INVESTOR" | "AGENT" | "ADMIN" | "VISITOR";
export type KnowledgeAccessLevel = "public" | "role" | "org" | "admin" | "private";
export type KnowledgeStatus = "DRAFT" | "IN_REVIEW" | "APPROVED" | "ARCHIVED" | "STALE";

export type KnowledgeScope = {
  role: KnowledgeRole;
  userId?: string | null;
  agencyId?: string | null;
};

export type KnowledgeChunk = {
  id: string;
  ordinal: number;
  text: string;
  tokenCount: number;
};

export type KnowledgeSource = {
  id: string;
  scope: KnowledgeRole | "ORG";
  title: string;
  status: KnowledgeStatus;
  version: number;
  language: string;
  accessLevel: KnowledgeAccessLevel;
  ownerId?: string | null;
  agencyId?: string | null;
  sourcePath?: string | null;
  sourceUrl?: string | null;
  effectiveAt?: string | null;
  reviewAt?: string | null;
  expiresAt?: string | null;
  chunks: KnowledgeChunk[];
};
