-- Backfill selected provider models into the canonical catalog (manual/custom providers without discovery caches).
INSERT INTO "AiModelCatalogue" (
  "id", "providerKey", "modelId", "displayName", "capabilitiesJson",
  "currency", "pricingSource", "isAvailable", "isEnabled", "isDefaultFast", "isDefaultStrong",
  "discoverySource", "lastDiscoveredAt", "createdAt", "updatedAt"
)
SELECT
  md5('selected:' || c."providerId" || ':' || c."selectedModel"),
  c."providerId",
  c."selectedModel",
  c."selectedModel",
  '["text"]',
  'USD',
  'unavailable',
  true,
  true,
  false,
  false,
  'selected_model',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "AiProviderConfig" c
WHERE c."selectedModel" IS NOT NULL
  AND btrim(c."selectedModel") <> ''
ON CONFLICT ("providerKey", "modelId") DO NOTHING;
