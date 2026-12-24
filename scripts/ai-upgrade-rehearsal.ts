/**
 * [INPUT]: depends on DIRECT_URL or DATABASE_URL, pg, prisma/migrations SQL and scripts/ai-gateway-upgrade-rollback.sql
 * [OUTPUT]: isolated-schema migration rehearsal result as sanitized JSON; always rolls back the transaction and drops its temporary schema
 * [POS]: local rehearsal entry point for Phase 2-4 AI migrations; applies pre-Phase-2 schema plus synthetic legacy rows, runs Phase 2-4 migrations and the rollback SQL without touching real application tables
 * [PROTOCOL]: Update this header on change, then check scripts/CLAUDE.md
 */
import { createRequire } from "node:module";
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";

type PgQueryResult = { rows: Record<string, unknown>[] };
type PgClient = {
  connect(): Promise<void>;
  query(sql: string, params?: unknown[]): Promise<PgQueryResult>;
  end(): Promise<void>;
};
type PgClientConstructor = new (config: { connectionString: string }) => PgClient;

const connectionString = ((process.env.DIRECT_URL ?? "").trim() || (process.env.DATABASE_URL ?? "").trim());
if (!connectionString) {
  console.error("AI migration rehearsal failed: DIRECT_URL or DATABASE_URL is required");
  process.exit(1);
}

const PHASE2_START = "20261223000000";
const PHASE4_END = "20261224000030";
const rollbackFile = "scripts/ai-gateway-upgrade-rollback.sql";
if (!existsSync(rollbackFile)) {
  console.error(`AI migration rehearsal failed: ${rollbackFile} is missing`);
  process.exit(1);
}

function migrationDirectories(): { pre: string[]; upgrade: string[] } {
  const directories = readdirSync("prisma/migrations", { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((name) => existsSync(`prisma/migrations/${name}/migration.sql`))
    .sort();
  return {
    pre: directories.filter((name) => name.slice(0, 14) < PHASE2_START),
    upgrade: directories.filter((name) => name.slice(0, 14) >= PHASE2_START && name.slice(0, 14) <= PHASE4_END),
  };
}

function rollbackStatements(): string {
  return readFileSync(rollbackFile, "utf8").replace(/^\s*(?:BEGIN|COMMIT);\s*$/gim, "");
}

const require = createRequire(import.meta.url);
const { Client } = require("pg") as { Client: PgClientConstructor };
const client = new Client({ connectionString });
const schema = `ai_upgrade_rehearsal_${randomBytes(4).toString("hex")}`;
const { pre, upgrade } = migrationDirectories();
if (pre.length === 0 || upgrade.length === 0) {
  console.error("AI migration rehearsal failed: expected pre-upgrade and Phase 2-4 migrations");
  process.exit(1);
}

let inTransaction = false;

async function scalar(sql: string, params?: unknown[]): Promise<number> {
  const result = await client.query(sql, params);
  return Number(result.rows[0]?.count ?? 0);
}

async function main(): Promise<void> {
  await client.connect();
  await client.query("BEGIN");
  inTransaction = true;
  await client.query(`CREATE SCHEMA "${schema}"`);
  await client.query(`SET LOCAL search_path TO "${schema}"`);

  for (const name of pre) {
    await client.query(readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8"));
  }

  const providerConfig = JSON.stringify({
    providers: {
      custom_minimax: {
        baseUrl: "https://provider.example.test/v1",
        selectedModel: "MiniMax-M2.5",
        apiKey: "enc:v1:synthetic-static-key",
        connection: { status: "connected", checkedAt: "2026-12-24T00:00:00.000Z", message: null },
        modelsCache: {
          syncedAt: "2026-12-24T00:00:00.000Z",
          source: "manual",
          models: [
            { id: "MiniMax-M2.5", label: "MiniMax M2.5", capabilities: ["text"], promptPrice: 0.3, completionPrice: 1.2 },
          ],
        },
      },
      acme: {
        baseUrl: "https://acme.example.test/v1",
        selectedModel: "Acme-1",
        apiKey: "enc:v1:synthetic-acme-key",
      },
    },
  });
  await client.query(
    `INSERT INTO "Setting" ("key", "value", "updatedAt") VALUES ('aiProviderConfig', $1, CURRENT_TIMESTAMP), ('aiProvider', 'custom_minimax', CURRENT_TIMESTAMP)`,
    [providerConfig],
  );
  await client.query(
    `INSERT INTO "AiCustomProvider" ("id", "providerKey", "displayName", "gatewayProviderPath", "encryptedApiKey", "updatedAt")
     VALUES ('synthetic-custom', 'minimax', 'Synthetic MiniMax', '/v1', 'enc:v1:synthetic-custom-key', CURRENT_TIMESTAMP)`,
  );
  await client.query(
    `INSERT INTO "AiModelCatalogue" ("id", "providerKey", "modelId", "displayName", "discoverySource", "lastDiscoveredAt", "updatedAt")
     VALUES ('synthetic-existing', 'minimax', 'Existing-Model', 'Existing Model', 'cf_api', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
  );

  for (const name of upgrade) {
    await client.query(readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8"));
  }

  const migrated = {
    gatewayRoutes: await scalar(`SELECT count(*)::int AS count FROM "AiGatewayRoute"`),
    gatewayPathMatched: await scalar(
      `SELECT count(*)::int AS count FROM "AiGatewayRoute" WHERE "gatewayId" = 'cloudflare' AND "providerId" = 'custom_minimax' AND "providerPath" = '/v1'`,
    ),
    providerConfigs: await scalar(`SELECT count(*)::int AS count FROM "AiProviderConfig"`),
    credentials: await scalar(`SELECT count(*)::int AS count FROM "AiProviderCredential"`),
    selectionMatched: await scalar(
      `SELECT count(*)::int AS count FROM "AiProviderSelection" WHERE "id" = 'default' AND "providerId" = 'custom_minimax'`,
    ),
    catalogModels: await scalar(`SELECT count(*)::int AS count FROM "AiModelCatalogue"`),
    selectedModelsMissing: await scalar(
      `SELECT count(*)::int AS count FROM "AiProviderConfig" c
        WHERE c."selectedModel" <> '' AND NOT EXISTS (
          SELECT 1 FROM "AiModelCatalogue" m WHERE m."providerKey" = c."providerId" AND m."modelId" = c."selectedModel"
        )`,
    ),
    cachedPricingMigrated: await scalar(
      `SELECT count(*)::int AS count FROM "AiModelCatalogue"
        WHERE "providerKey" = 'custom_minimax' AND "modelId" = 'MiniMax-M2.5'
          AND "pricingSource" = 'synced' AND "inputPricePerM" = 0.3 AND "outputPricePerM" = 1.2`,
    ),
  };

  await client.query(rollbackStatements());

  const rolledBack = {
    gatewayRouteTablePresent: await scalar(`SELECT count(*)::int AS count FROM pg_tables WHERE schemaname = $1 AND tablename = 'AiGatewayRoute'`, [schema]),
    normalizedTablesPresent: await scalar(
      `SELECT count(*)::int AS count FROM pg_tables
        WHERE schemaname = $1 AND tablename IN ('AiProviderConfig', 'AiProviderCredential', 'AiProviderSelection')`,
      [schema],
    ),
    catalogRowsRemaining: await scalar(`SELECT count(*)::int AS count FROM "AiModelCatalogue"`),
    legacyCustomPath: await scalar(
      `SELECT count(*)::int AS count FROM "AiCustomProvider" WHERE "providerKey" = 'minimax' AND "gatewayProviderPath" = '/v1'`,
    ),
    legacySettings: await scalar(`SELECT count(*)::int AS count FROM "Setting" WHERE "key" IN ('aiProviderConfig', 'aiProvider')`),
  };

  const failures: string[] = [];
  if (migrated.gatewayRoutes !== 1 || migrated.gatewayPathMatched !== 1) failures.push("gateway route backfill");
  if (migrated.providerConfigs !== 2 || migrated.credentials !== 2 || migrated.selectionMatched !== 1) failures.push("provider config/credential/selection backfill");
  if (migrated.catalogModels !== 3 || migrated.selectedModelsMissing !== 0 || migrated.cachedPricingMigrated !== 1) failures.push("catalog backfill");
  if (rolledBack.gatewayRouteTablePresent !== 0 || rolledBack.normalizedTablesPresent !== 0) failures.push("rollback table cleanup");
  if (rolledBack.catalogRowsRemaining !== 1) failures.push("rollback catalog preservation");
  if (rolledBack.legacyCustomPath !== 1 || rolledBack.legacySettings !== 2) failures.push("rollback legacy state");

  console.log(JSON.stringify({ ok: failures.length === 0, migrationsRehearsed: upgrade.length, migrated, rolledBack, failures }, null, 2));
  if (failures.length > 0) {
    console.error(`AI migration rehearsal failed: ${failures.join(", ")}`);
    process.exitCode = 1;
  }
}

try {
  await main();
} catch (error) {
  console.error("AI migration rehearsal failed:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  if (inTransaction) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // The transaction may already be aborted.
    }
  }
  try {
    await client.end();
  } catch {
    // The connection may already be closed after an error.
  }
}
