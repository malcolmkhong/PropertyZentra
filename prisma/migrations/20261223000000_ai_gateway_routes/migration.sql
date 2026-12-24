-- Phase 2 gateway route ownership: move gateway-specific provider paths out of provider records.
CREATE TABLE "AiGatewayRoute" (
  "id" TEXT NOT NULL,
  "gatewayId" TEXT NOT NULL,
  "providerId" TEXT NOT NULL,
  "providerPath" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AiGatewayRoute_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AiGatewayRoute_gatewayId_providerId_key" ON "AiGatewayRoute"("gatewayId", "providerId");
CREATE INDEX "AiGatewayRoute_gatewayId_idx" ON "AiGatewayRoute"("gatewayId");

-- Backfill existing Cloudflare custom-provider paths. The legacy column remains
-- during the compatibility window and is removed in the cleanup migration.
INSERT INTO "AiGatewayRoute" ("id", "gatewayId", "providerId", "providerPath", "createdAt", "updatedAt")
SELECT
  md5(random()::text || clock_timestamp()::text),
  'cloudflare',
  'custom_' || "providerKey",
  btrim("gatewayProviderPath"),
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "AiCustomProvider"
WHERE btrim("gatewayProviderPath") <> ''
ON CONFLICT ("gatewayId", "providerId") DO NOTHING;
