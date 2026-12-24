/*
 * [INPUT]: depends on the pre-upgrade Prisma schema (20261223000000 through 20261224000030 applied)
 * [OUTPUT]: manual rollback SQL for AI gateway routes, normalized provider config/credentials and catalog backfill; does not print or contain secrets
 * [POS]: disaster-recovery runbook companion to scripts/ai-upgrade-migration.ts; run only after snapshotting Setting, AiCustomProvider, AiGatewayRoute, AiProviderConfig, AiProviderCredential, AiProviderSelection and AiModelCatalogue
 * [PROTOCOL]: Update this header on change, then check scripts/CLAUDE.md
 *
 * Rollback rules:
 * 1. Restore the pre-upgrade Setting rows and AiCustomProvider rows from the snapshot before
 *    reverting runtime code. Old code reads those legacy rows; admin edits made after the
 *    migration exist only in the normalized tables and are lost otherwise.
 * 2. Never print provider keys or gateway tokens while inspecting or restoring snapshots.
 * 3. Execute inside one transaction. This file is manual and is never run by the build.
 * 4. Legacy AiCustomProvider.gatewayProviderPath and encryptedApiKey stay readable during the
 *    compatibility window. If a later contract migration removed gatewayProviderPath, the
 *    guarded ALTER below restores the column before the route table is dropped.
 */

BEGIN;

-- Phase 4: remove catalog rows created by the backfill migrations only. Rows synced from the
-- Cloudflare discovery API or edited by admins after cutover stay unless the snapshot restore
-- replaces the whole table.
DELETE FROM "AiModelCatalogue"
 WHERE "discoverySource" IN ('provider_cache', 'selected_model');

-- Phase 2: restore the legacy provider column if a later contract migration removed it.
ALTER TABLE "AiCustomProvider"
  ADD COLUMN IF NOT EXISTS "gatewayProviderPath" TEXT NOT NULL DEFAULT '';

UPDATE "AiCustomProvider" p
   SET "gatewayProviderPath" = COALESCE(r."providerPath", '')
  FROM "AiGatewayRoute" r
 WHERE r."gatewayId" = 'cloudflare'
   AND r."providerId" = 'custom_' || p."providerKey"
   AND btrim(p."gatewayProviderPath") = '';

DROP TABLE IF EXISTS "AiGatewayRoute";

-- Phase 3: drop normalized tables after the legacy Setting/custom-provider snapshot is restored.
-- Pre-upgrade runtime reads Setting aiProviderConfig/aiProvider and AiCustomProvider.encryptedApiKey.
DROP TABLE IF EXISTS "AiProviderSelection";
DROP TABLE IF EXISTS "AiProviderCredential";
DROP TABLE IF EXISTS "AiProviderConfig";

COMMIT;
