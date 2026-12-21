-- M1 memory lifecycle: explicit tombstone timestamp.

ALTER TABLE "AiMemory" ADD COLUMN "deletedAt" TIMESTAMP(3);
