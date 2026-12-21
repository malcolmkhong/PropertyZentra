-- M2 memory consolidation: supersede lineage, immutable revisions, and scoped retrieval index.
ALTER TABLE "AiMemory"
  ADD COLUMN "supersededAt" TIMESTAMP(3),
  ADD COLUMN "supersededBy" TEXT;

CREATE TABLE "AiMemoryRevision" (
  "id" TEXT NOT NULL,
  "memoryId" TEXT NOT NULL,
  "revision" INTEGER NOT NULL,
  "action" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "confidence" DOUBLE PRECISION NOT NULL,
  "sourceType" TEXT NOT NULL,
  "sourceChatId" TEXT,
  "sourceMessageId" TEXT,
  "expiresAt" TIMESTAMP(3),
  "deletedAt" TIMESTAMP(3),
  "supersededBy" TEXT,
  "reason" TEXT,
  "actorType" TEXT NOT NULL DEFAULT 'SYSTEM',
  "actorId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AiMemoryRevision_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AiMemoryRevision_memoryId_revision_key" ON "AiMemoryRevision"("memoryId", "revision");
CREATE INDEX "AiMemoryRevision_memoryId_createdAt_idx" ON "AiMemoryRevision"("memoryId", "createdAt");
CREATE INDEX "AiMemoryRevision_createdAt_idx" ON "AiMemoryRevision"("createdAt");
CREATE INDEX "AiMemory_scopeType_scopeId_assistant_namespace_status_expiresAt_idx"
  ON "AiMemory"("scopeType", "scopeId", "assistant", "namespace", "status", "expiresAt");

ALTER TABLE "AiMemoryRevision"
  ADD CONSTRAINT "AiMemoryRevision_memoryId_fkey"
  FOREIGN KEY ("memoryId") REFERENCES "AiMemory"("id") ON DELETE CASCADE ON UPDATE CASCADE;
