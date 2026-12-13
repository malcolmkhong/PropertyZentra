-- Add dataset expiry for governed evaluation snapshots.

ALTER TABLE "AiDatasetSnapshot" ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);
