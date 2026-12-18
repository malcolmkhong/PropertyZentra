/**
 * [INPUT]: depends on .env.example, optional .env/.env.local files, .vercel/project.json, and optional VERCEL_TOKEN for metadata-only Vercel inspection
 * [OUTPUT]: validates canonical env key parity, duplicate keys, canonical URL origins, secret template hygiene, and required Vercel Production keys; exits non-zero on drift without printing values
 * [POS]: local environment contract check; supports organization and Vercel sync without reading or exposing secret values
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { existsSync, readFileSync } from "node:fs";

type EnvFile = { keys: string[]; values: Map<string, string> };

const LOCAL_ONLY_KEYS = new Set([
  "MAP_TEST_BASE_URL",
  "MAP_TEST_DATABASE_URL",
  "VERCEL_TOKEN",
  "VERCEL_OIDC_TOKEN",
]);

const SECRET_KEYS = new Set([
  "BETTER_AUTH_SECRET",
  "BETTER_AUTH_API_KEY",
  "GOOGLE_CLIENT_SECRET",
  "CLOUDFLARE_API_TOKEN",
  "CLOUDFLARE_AI_GATEWAY_TOKEN",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "TURNSTILE_SECRET_KEY",
  "CRON_SECRET",
  "PROVIDER_KEY_ENCRYPTION_SECRET",
  "MAP_PROVIDER_API_KEY",
]);

const LEGACY_AUTH_KEYS = ["AUTH_MODE", "NEXTAUTH_URL", "NEXTAUTH_SECRET"];

const REQUIRED_VERCEL_PRODUCTION_KEYS = [
  "DATABASE_URL",
  "NEXT_PUBLIC_APP_URL",
  "BETTER_AUTH_URL",
  "BETTER_AUTH_SECRET",
  "BETTER_AUTH_API_KEY",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "CLOUDFLARE_AI_GATEWAY_BASE_URL",
  "CLOUDFLARE_AI_GATEWAY_TOKEN",
  "PROVIDER_KEY_ENCRYPTION_SECRET",
  "R2_ACCOUNT_ID",
  "R2_BUCKET",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_ENDPOINT",
  "CRON_SECRET",
];

const failures: string[] = [];

function parseEnvFile(file: string): EnvFile | null {
  if (!existsSync(file)) return null;
  const keys: string[] = [];
  const values = new Map<string, string>();
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    const key = match[1];
    if (values.has(key)) failures.push(`${file}: duplicate key ${key}`);
    keys.push(key);
    values.set(key, match[2].trim().replace(/^["']|["']$/g, ""));
  }
  return { keys, values };
}

function readPrivateToken(): string {
  for (const file of [".env.local", ".env"]) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const match = line.match(/^\s*VERCEL_TOKEN\s*=\s*(.*)$/);
      if (!match) continue;
      const value = match[1].trim().replace(/^["']|["']$/g, "");
      if (value) return value;
    }
  }
  return "";
}

async function validateVercel(): Promise<void> {
  // Prefer the local machine token file; shell env can hold an older token.
  const token = readPrivateToken() || (process.env.VERCEL_TOKEN ?? "").trim();
  if (!token) {
    failures.push("Vercel check skipped: VERCEL_TOKEN not found; run with --vercel after configuring .env.local or environment");
    return;
  }
  let projectId = (process.env.VERCEL_PROJECT_ID ?? "").trim();
  let orgId = (process.env.VERCEL_ORG_ID ?? "").trim();
  if ((!projectId || !orgId) && existsSync(".vercel/project.json")) {
    const project = JSON.parse(readFileSync(".vercel/project.json", "utf8")) as { projectId?: string; orgId?: string };
    projectId ||= project.projectId ?? "";
    orgId ||= project.orgId ?? "";
  }
  if (!projectId || !orgId) {
    failures.push("Vercel check failed: project/org id unavailable");
    return;
  }
  const response = await fetch(
    `https://api.vercel.com/v9/projects/${projectId}/env?teamId=${orgId}&decrypt=false&limit=100`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!response.ok) {
    failures.push(`Vercel check failed: env metadata request returned ${response.status}`);
    return;
  }
  const data = (await response.json()) as { envs?: { key: string; target?: string[] }[] };
  const productionKeys = new Set(
    (data.envs ?? []).filter((entry) => (entry.target ?? []).includes("production")).map((entry) => entry.key),
  );
  for (const key of REQUIRED_VERCEL_PRODUCTION_KEYS) {
    if (!productionKeys.has(key)) failures.push(`Vercel Production is missing required key ${key}`);
  }
  console.log(`Vercel metadata checked: ${productionKeys.size} Production keys visible (values not read)`);
}

const example = parseEnvFile(".env.example");
const env = parseEnvFile(".env");
const local = parseEnvFile(".env.local");
if (!example) failures.push("Missing .env.example");
if (!env) failures.push("Missing .env");

if (example && env) {
  const exampleKeys = new Set(example.keys);
  for (const key of env.keys) {
    if (!LOCAL_ONLY_KEYS.has(key) && !exampleKeys.has(key)) {
      failures.push(`.env key ${key} is not defined in .env.example`);
    }
  }
  for (const key of example.keys) {
    if (!LOCAL_ONLY_KEYS.has(key) && !env.values.has(key)) {
      failures.push(`.env is missing canonical key ${key}`);
    }
  }
  for (const key of SECRET_KEYS) {
    const exampleValue = example.values.get(key);
    const envValue = env.values.get(key);
    if (exampleValue && envValue && exampleValue === envValue) {
      failures.push(`.env.example contains the real value for secret key ${key}`);
    }
  }
  for (const file of [example, env]) {
    for (const key of ["BETTER_AUTH_URL", "NEXT_PUBLIC_APP_URL"]) {
      const value = file.values.get(key);
      if (value && value.endsWith("/")) failures.push(`${key} must not end with a trailing slash`);
    }
  }
  for (const [name, file] of [[".env.example", example], [".env", env]] as const) {
    for (const key of LEGACY_AUTH_KEYS) {
      if (file.values.has(key)) failures.push(`${name} contains obsolete auth key ${key}`);
    }
  }
}

if (local && env) {
  for (const key of local.keys) {
    if (env.values.has(key)) failures.push(`.env.local duplicates .env key ${key}`);
  }
}

if (failures.length > 0) {
  console.error("Environment contract check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

if (process.argv.includes("--vercel")) await validateVercel();
if (failures.length > 0) {
  console.error("Environment contract check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log("Environment contract check passed.");
