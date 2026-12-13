-- Create chat archive registry for verified encrypted R2 objects.

CREATE TABLE IF NOT EXISTS "ChatArchive" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "objectKey" TEXT NOT NULL,
    "checksum" TEXT NOT NULL,
    "byteLength" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "restoredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChatArchive_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ChatArchive_objectKey_key" ON "ChatArchive"("objectKey");
CREATE INDEX IF NOT EXISTS "ChatArchive_tenantId_role_createdAt_idx" ON "ChatArchive"("tenantId", "role", "createdAt");
CREATE INDEX IF NOT EXISTS "ChatArchive_sessionId_status_idx" ON "ChatArchive"("sessionId", "status");
