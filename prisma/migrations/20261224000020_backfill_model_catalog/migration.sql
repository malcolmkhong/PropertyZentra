-- Backfill runtime provider model caches into the canonical AiModelCatalogue table.
WITH cached_models AS (
  SELECT
    c."providerId" AS provider_id,
    elem.model_json AS model
  FROM "AiProviderConfig" c
  CROSS JOIN LATERAL jsonb_array_elements(
    CASE
      WHEN c."modelsCacheJson" ~ '^\s*\{'
        AND jsonb_typeof(c."modelsCacheJson"::jsonb) = 'object'
        AND jsonb_typeof(c."modelsCacheJson"::jsonb->'models') = 'array'
        THEN c."modelsCacheJson"::jsonb->'models'
      ELSE '[]'::jsonb
    END
  ) AS elem(model_json)
)
INSERT INTO "AiModelCatalogue" (
  "id", "providerKey", "modelId", "displayName", "capabilitiesJson",
  "inputPricePerM", "outputPricePerM", "currency", "pricingSource", "pricingUpdatedAt",
  "isAvailable", "isEnabled", "isDefaultFast", "isDefaultStrong", "discoverySource",
  "lastDiscoveredAt", "createdAt", "updatedAt"
)
SELECT
  md5(random()::text || clock_timestamp()::text || c.provider_id || (c.model->>'id')),
  c.provider_id,
  c.model->>'id',
  COALESCE(NULLIF(c.model->>'label', ''), c.model->>'id'),
  CASE
    WHEN jsonb_typeof(c.model->'capabilities') = 'array' THEN (c.model->'capabilities')::text
    ELSE '["text"]'
  END,
  CASE WHEN jsonb_typeof(c.model->'promptPrice') = 'number' THEN (c.model->>'promptPrice')::double precision ELSE NULL END,
  CASE WHEN jsonb_typeof(c.model->'completionPrice') = 'number' THEN (c.model->>'completionPrice')::double precision ELSE NULL END,
  'USD',
  CASE WHEN jsonb_typeof(c.model->'promptPrice') = 'number' AND jsonb_typeof(c.model->'completionPrice') = 'number' THEN 'synced' ELSE 'unavailable' END,
  CASE WHEN jsonb_typeof(c.model->'promptPrice') = 'number' AND jsonb_typeof(c.model->'completionPrice') = 'number' THEN CURRENT_TIMESTAMP ELSE NULL END,
  true,
  true,
  false,
  false,
  'provider_cache',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM cached_models c
WHERE c.model->>'id' IS NOT NULL
  AND c.model->>'id' <> ''
ON CONFLICT ("providerKey", "modelId") DO NOTHING;
