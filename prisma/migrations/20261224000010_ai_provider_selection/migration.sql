-- Normalize the selected platform AI provider out of the Setting table.
CREATE TABLE "AiProviderSelection" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "providerId" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AiProviderSelection_pkey" PRIMARY KEY ("id")
);

INSERT INTO "AiProviderSelection" ("id", "providerId", "createdAt", "updatedAt")
SELECT 'default', COALESCE(MIN("value"), ''), CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Setting"
WHERE "key" = 'aiProvider'
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "AiProviderSelection" ("id", "providerId", "createdAt", "updatedAt")
VALUES ('default', '', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
