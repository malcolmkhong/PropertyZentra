/**
 * [INPUT]: depends on DIRECT_URL or DATABASE_URL, pg, and the Phase 2-4 Prisma tables/columns
 * [OUTPUT]: read-only preflight counts and post-migration backfill verification as sanitized JSON; exits non-zero on verification failure
 * [POS]: local/release verification entry point for the AI gateway/provider/catalog migrations; prints counts only, never credential or configuration values
 * [PROTOCOL]: Update this header on change, then check scripts/CLAUDE.md
 */
import { createRequire } from "node:module";

type PgQueryResult = { rows: Record<string, unknown>[] };
type PgClient = {
  connect(): Promise<void>;
  query(sql: string, params?: unknown[]): Promise<PgQueryResult>;
  end(): Promise<void>;
};
type PgClientConstructor = new (config: { connectionString: string }) => PgClient;

const mode = process.argv[2] === "verify" ? "verify" : "preflight";
const connectionString = ((process.env.DIRECT_URL ?? "").trim() || (process.env.DATABASE_URL ?? "").trim());
if (!connectionString) {
  console.error("AI upgrade migration check failed: DIRECT_URL or DATABASE_URL is required");
  process.exit(1);
}

const EXPECTED_MIGRATIONS = [
  "20261223000000_ai_gateway_routes",
  "20261224000000_ai_provider_config_tables",
  "20261224000010_ai_provider_selection",
  "20261224000020_backfill_model_catalog",
  "20261224000030_catalog_selected_models",
];

const require = createRequire(import.meta.url);
const { Client } = require("pg") as { Client: PgClientConstructor };
const client = new Client({ connectionString });

async function count(sql: string, params?: unknown[]): Promise<number> {
  const result = await client.query(sql, params);
  const value = result.rows[0]?.count;
  return Number(value ?? 0);
}

async function columnExists(table: string, column: string): Promise<boolean> {
  return (
    (await count(
      `SELECT count(*)::int AS count
         FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2`,
      [table, column],
    )) > 0
  );
}

async function appliedMigrations(): Promise<string[]> {
  const result = await client.query(
    `SELECT migration_name
       FROM "_prisma_migrations"
      WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
      ORDER BY migration_name`,
  );
  return result.rows.map((row) => String(row.migration_name));
}

async function collect(): Promise<Record<string, number | string[] | boolean | string>> {
  const applied = await appliedMigrations();
  const legacyGatewayColumn = await columnExists("AiCustomProvider", "gatewayProviderPath");
  const legacyCustomKeyColumn = await columnExists("AiCustomProvider", "encryptedApiKey");

  const legacyProviderConfigs = await count(
    `SELECT count(*)::int AS count
       FROM "Setting"
      WHERE "key" = 'aiProviderConfig' AND jsonb_typeof("value"::jsonb) = 'object'`,
  );
  const legacySelectionSet = await count(
    `SELECT count(*)::int AS count
       FROM "Setting"
      WHERE "key" = 'aiProvider' AND btrim("value") <> ''`,
  );

  const customProviders = await count(`SELECT count(*)::int AS count FROM "AiCustomProvider"`);
  const legacyGatewayPaths = legacyGatewayColumn
    ? await count(
        `SELECT count(*)::int AS count
           FROM "AiCustomProvider"
          WHERE btrim("gatewayProviderPath") <> ''`,
      )
    : 0;
  const legacyCustomKeys = legacyCustomKeyColumn
    ? await count(
        `SELECT count(*)::int AS count
           FROM "AiCustomProvider"
          WHERE COALESCE("encryptedApiKey", '') <> ''`,
      )
    : 0;

  const gatewayRoutes = await count(`SELECT count(*)::int AS count FROM "AiGatewayRoute"`);
  const gatewayRoutesMissing = legacyGatewayColumn
    ? await count(
        `SELECT count(*)::int AS count
           FROM "AiCustomProvider" p
          WHERE btrim(p."gatewayProviderPath") <> ''
            AND NOT EXISTS (
              SELECT 1 FROM "AiGatewayRoute" r
               WHERE r."gatewayId" = 'cloudflare'
                 AND r."providerId" = 'custom_' || p."providerKey"
            )`,
      )
    : 0;
  const providerConfigs = await count(`SELECT count(*)::int AS count FROM "AiProviderConfig"`);
  const credentials = await count(`SELECT count(*)::int AS count FROM "AiProviderCredential"`);
  const selections = await count(`SELECT count(*)::int AS count FROM "AiProviderSelection"`);
  const catalogModels = await count(`SELECT count(*)::int AS count FROM "AiModelCatalogue"`);
  const discoveryCatalogModels = await count(
    `SELECT count(*)::int AS count
       FROM "AiModelCatalogue"
      WHERE "discoverySource" IN ('provider_cache', 'selected_model')`,
  );

  const legacyProvidersMissing = await count(
    `SELECT count(DISTINCT p.key)::int AS count
       FROM "Setting" s
       CROSS JOIN LATERAL jsonb_each(COALESCE(s."value"::jsonb->'providers', '{}'::jsonb)) AS p(key, value)
      WHERE s."key" = 'aiProviderConfig'
        AND jsonb_typeof(s."value"::jsonb) = 'object'
        AND NOT EXISTS (
          SELECT 1 FROM "AiProviderConfig" c WHERE c."providerId" = p.key
        )`,
  );
  const legacyCustomKeysMissing = legacyCustomKeyColumn
    ? await count(
        `SELECT count(*)::int AS count
           FROM "AiCustomProvider" p
          WHERE COALESCE(p."encryptedApiKey", '') <> ''
            AND NOT EXISTS (
              SELECT 1 FROM "AiProviderCredential" c
               WHERE c."providerId" = 'custom_' || p."providerKey"
            )`,
      )
    : 0;
  const selectedModelsMissingCatalog = await count(
    `SELECT count(*)::int AS count
       FROM "AiProviderConfig" c
      WHERE btrim(c."selectedModel") <> ''
        AND NOT EXISTS (
          SELECT 1 FROM "AiModelCatalogue" m
           WHERE m."providerKey" = c."providerId"
             AND m."modelId" = c."selectedModel"
        )`,
  );
  const plaintextCredentials = await count(
    `SELECT count(*)::int AS count
       FROM "AiProviderCredential"
      WHERE "encryptedKey" <> '' AND "encryptedKey" NOT LIKE 'enc:v1:%'`,
  );
  const selectedProviderMissing = await count(
    `SELECT count(*)::int AS count
       FROM "AiProviderSelection" s
      WHERE btrim(s."providerId") <> ''
        AND NOT EXISTS (
          SELECT 1 FROM "AiProviderConfig" c WHERE c."providerId" = s."providerId"
        )`,
  );

  const missingMigrations = EXPECTED_MIGRATIONS.filter((name) => !applied.includes(name));
  const issues: string[] = [];
  if (missingMigrations.length > 0) issues.push("expected_migrations_missing");
  if (gatewayRoutesMissing > 0) issues.push("legacy_gateway_paths_unmapped");
  if (legacyProvidersMissing > 0) issues.push("legacy_provider_configs_missing");
  if (legacyCustomKeysMissing > 0) issues.push("legacy_custom_keys_missing");
  if (selectedModelsMissingCatalog > 0) issues.push("selected_models_missing_catalog");
  if (plaintextCredentials > 0) issues.push("plaintext_credentials_present");
  if (selectedProviderMissing > 0) issues.push("selected_provider_missing_config");

  return {
    mode,
    checkedAt: new Date().toISOString(),
    appliedCount: applied.length,
    missingMigrations,
    legacyGatewayColumnPresent: legacyGatewayColumn,
    legacyCustomKeyColumnPresent: legacyCustomKeyColumn,
    legacyProviderConfigs,
    legacySelectionRows: legacySelectionSet,
    customProviders,
    legacyGatewayPaths,
    legacyCustomKeys,
    gatewayRoutes,
    gatewayRoutesMissing,
    providerConfigs,
    credentials,
    selections,
    catalogModels,
    discoveryCatalogModels,
    legacyProvidersMissing,
    legacyCustomKeysMissing,
    selectedModelsMissingCatalog,
    plaintextCredentials,
    selectedProviderMissing,
    issues,
  };
}

try {
  await client.connect();
  const result = await collect();
  console.log(JSON.stringify(result, null, 2));
  if (mode === "verify" && Array.isArray(result.issues) && result.issues.length > 0) {
    console.error(`AI upgrade migration verification failed: ${result.issues.join(", ")}`);
    process.exitCode = 1;
  }
} catch (error) {
  console.error("AI upgrade migration check failed:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  try {
    await client.end();
  } catch {
    // The connection may already be closed after an error.
  }
}
