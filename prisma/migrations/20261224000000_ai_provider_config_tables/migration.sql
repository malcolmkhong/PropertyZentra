-- Phase 3 provider configuration and credential storage: normalized tables and backfill.
CREATE TABLE "AiProviderConfig" (
  "providerId" TEXT NOT NULL,
  "baseUrl" TEXT NOT NULL DEFAULT '',
  "selectedModel" TEXT NOT NULL DEFAULT '',
  "modelsCacheJson" TEXT NOT NULL DEFAULT '{"syncedAt":null,"source":null,"models":[]}',
  "connectionStatus" TEXT NOT NULL DEFAULT 'not_connected',
  "connectionCheckedAt" TIMESTAMP(3),
  "connectionMessage" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AiProviderConfig_pkey" PRIMARY KEY ("providerId")
);

CREATE TABLE "AiProviderCredential" (
  "providerId" TEXT NOT NULL,
  "encryptedKey" TEXT NOT NULL,
  "keyVersion" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AiProviderCredential_pkey" PRIMARY KEY ("providerId")
);

INSERT INTO "AiProviderConfig" (
  "providerId", "baseUrl", "selectedModel", "modelsCacheJson",
  "connectionStatus", "connectionCheckedAt", "connectionMessage",
  "createdAt", "updatedAt"
)
SELECT
  p.key,
  COALESCE(p.value->>'baseUrl', ''),
  COALESCE(p.value->>'selectedModel', ''),
  COALESCE(p.value->'modelsCache', '{"syncedAt":null,"source":null,"models":[]}'::jsonb)::text,
  COALESCE(p.value->'connection'->>'status', 'not_connected'),
  CASE
    WHEN NULLIF(p.value->'connection'->>'checkedAt', '') IS NOT NULL
      THEN (p.value->'connection'->>'checkedAt')::timestamptz
    ELSE NULL
  END,
  p.value->'connection'->>'message',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Setting" s
CROSS JOIN LATERAL jsonb_each(COALESCE(s.value::jsonb->'providers', '{}'::jsonb)) AS p(key, value)
WHERE s.key = 'aiProviderConfig'
  AND jsonb_typeof(s.value::jsonb) = 'object'
ON CONFLICT ("providerId") DO NOTHING;

INSERT INTO "AiProviderCredential" ("providerId", "encryptedKey", "keyVersion", "createdAt", "updatedAt")
SELECT
  p.key,
  p.value->>'apiKey',
  1,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Setting" s
CROSS JOIN LATERAL jsonb_each(COALESCE(s.value::jsonb->'providers', '{}'::jsonb)) AS p(key, value)
WHERE s.key = 'aiProviderConfig'
  AND jsonb_typeof(s.value::jsonb) = 'object'
  AND COALESCE(p.value->>'apiKey', '') <> ''
ON CONFLICT ("providerId") DO UPDATE SET
  "encryptedKey" = EXCLUDED."encryptedKey",
  "updatedAt" = CURRENT_TIMESTAMP;

INSERT INTO "AiProviderCredential" ("providerId", "encryptedKey", "keyVersion", "createdAt", "updatedAt")
SELECT
  'custom_' || "providerKey",
  "encryptedApiKey",
  1,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "AiCustomProvider"
WHERE COALESCE("encryptedApiKey", '') <> ''
ON CONFLICT ("providerId") DO UPDATE SET
  "encryptedKey" = EXCLUDED."encryptedKey",
  "updatedAt" = CURRENT_TIMESTAMP;
