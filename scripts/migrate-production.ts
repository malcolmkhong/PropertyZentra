/**
 * [INPUT]: depends on DIRECT_URL, the Prisma CLI, the pg client, and prisma/migrations
 * [OUTPUT]: runs one controlled `prisma migrate deploy` (mode deploy) or verifies migration state (mode verify) and writes migration metadata JSON
 * [POS]: release-time database migration boundary; runs only in the GitHub production release job after the staged container image exists and before production promotion
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

type PgQueryResult = { rows: Record<string, unknown>[] };
type PgClient = {
  connect(): Promise<void>;
  query(sql: string, params?: unknown[]): Promise<PgQueryResult>;
  end(): Promise<void>;
};
type PgClientConstructor = new (config: { connectionString: string }) => PgClient;

const LOCK_KEY_1 = 1886808434;
const LOCK_KEY_2 = 20261216;

const mode = process.argv[2] === "verify" ? "verify" : "deploy";
const outIndex = process.argv.indexOf("--out");
const outFile = outIndex >= 0 ? process.argv[outIndex + 1] : process.env.MIGRATION_METADATA_FILE;
const directUrl = (process.env.DIRECT_URL ?? "").trim();

function fail(message: string): never {
  console.error(`Migration ${mode} failed: ${message}`);
  process.exit(1);
}

function runPrisma(args: string[], capture: boolean): { status: number; output: string } {
  const result = spawnSync("bunx", ["prisma", ...args], {
    stdio: capture ? "pipe" : "inherit",
    encoding: "utf8",
    // Prisma validates env("DATABASE_URL") even when migrate uses directUrl;
    // supply DIRECT_URL as the validation value when only the direct URL is present.
    env: {
      ...process.env,
      DATABASE_URL: (process.env.DATABASE_URL ?? "").trim() || directUrl,
      DIRECT_URL: directUrl,
    },
    shell: process.platform === "win32",
    maxBuffer: 10 * 1024 * 1024,
  });
  const output = capture ? `${result.stdout ?? ""}${result.stderr ?? ""}` : "";
  if (capture && output) process.stdout.write(output);
  return { status: result.status ?? 1, output };
}

function writeMetadata(payload: Record<string, unknown>): void {
  if (!outFile) return;
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, JSON.stringify(payload, null, 2) + "\n", "utf8");
  console.log(`Migration metadata written to ${outFile}`);
}

async function inspectMigrations(client: PgClient): Promise<{
  migrationVersion: string | null;
  appliedCount: number;
  latestFinishedAt: string | null;
  inFlight: string[];
}> {
  const status = runPrisma(["migrate", "status"], true);
  if (status.status !== 0) fail("prisma migrate status reported pending or failed migrations");

  const result = await client.query(
    `SELECT migration_name, finished_at, rolled_back_at
       FROM "_prisma_migrations"
      ORDER BY started_at DESC`,
  );
  const rows = result.rows;
  const inFlight = rows
    .filter((row) => row.finished_at == null && row.rolled_back_at == null)
    .map((row) => String(row.migration_name));
  if (inFlight.length > 0) {
    fail(`unfinished migration rows found: ${inFlight.join(", ")}`);
  }
  const finished = rows.filter((row) => row.finished_at != null && row.rolled_back_at == null);
  const latest = [...finished].sort(
    (a, b) => new Date(String(b.finished_at)).getTime() - new Date(String(a.finished_at)).getTime(),
  )[0];
  return {
    migrationVersion: latest ? String(latest.migration_name) : null,
    appliedCount: finished.length,
    latestFinishedAt: latest ? new Date(String(latest.finished_at)).toISOString() : null,
    inFlight,
  };
}

async function main(): Promise<void> {
  if (!directUrl) fail("DIRECT_URL is required");
  const require = createRequire(import.meta.url);
  const { Client } = require("pg") as { Client: PgClientConstructor };
  const client = new Client({ connectionString: directUrl });
  let lockHeld = false;

  try {
    await client.connect();

    if (mode === "deploy") {
      const lockResult = await client.query("SELECT pg_try_advisory_lock($1, $2) AS acquired", [
        LOCK_KEY_1,
        LOCK_KEY_2,
      ]);
      const acquired = lockResult.rows[0]?.acquired === true;
      if (!acquired) {
        fail("another production migration holds the advisory lock");
      }
      lockHeld = true;
      console.log("Acquired production migration advisory lock");

      const deployed = runPrisma(["migrate", "deploy"], false);
      if (deployed.status !== 0) {
        fail("prisma migrate deploy returned a non-zero exit code");
      }
    }

    const state = await inspectMigrations(client);
    const metadata = {
      mode,
      executedAt: new Date().toISOString(),
      migrationVersion: state.migrationVersion,
      appliedCount: state.appliedCount,
      latestFinishedAt: state.latestFinishedAt,
      verified: true,
    };
    console.log(
      `Migration ${mode} verified: version=${metadata.migrationVersion ?? "none"} applied=${metadata.appliedCount}`,
    );
    writeMetadata(metadata);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  } finally {
    if (lockHeld) {
      try {
        await client.query("SELECT pg_advisory_unlock($1, $2)", [LOCK_KEY_1, LOCK_KEY_2]);
        console.log("Released production migration advisory lock");
      } catch (error) {
        console.error("Failed to release migration advisory lock:", error instanceof Error ? error.message : error);
      }
    }
    try {
      await client.end();
    } catch {
      // The connection may already be closed after an error.
    }
  }
}

await main();
