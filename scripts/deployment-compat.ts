/**
 * [INPUT]: depends on repository files: Dockerfile.vercel, fly.toml, .dockerignore, package.json, bun.lock, vercel.json, next.config.ts, and prisma/migrations
 * [OUTPUT]: validates Vercel Container and Fly fallback deployment compatibility and migration safety; exits non-zero with a concrete failure list
 * [POS]: CI compatibility gate shared by Verify and auto-promote; catches build/migration/platform regressions before a release
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";

const failures: string[] = [];
const notes: string[] = [];

function read(file: string): string {
  const full = file;
  if (!existsSync(full)) {
    failures.push(`Missing required file: ${file}`);
    return "";
  }
  return readFileSync(full, "utf8");
}

function requireContains(file: string, needle: string, reason: string): void {
  const text = read(file);
  if (text && !text.includes(needle)) failures.push(`${file} must include ${JSON.stringify(needle)} (${reason})`);
}

function requireNotContains(file: string, pattern: RegExp, reason: string): void {
  const text = read(file);
  if (text && pattern.test(text)) failures.push(`${file} must not match ${pattern} (${reason})`);
}

const packageJsonText = read("package.json");
let packageJson: { scripts?: Record<string, string> } = {};
try {
  packageJson = JSON.parse(packageJsonText) as typeof packageJson;
} catch {
  failures.push("package.json is not valid JSON");
}

const scripts = packageJson.scripts ?? {};
if (scripts.build !== "bun scripts/build-production.ts") {
  failures.push("package.json build script must be `bun scripts/build-production.ts`");
}
if (scripts["db:migrate:controlled"] !== "bun scripts/migrate-production.ts deploy") {
  failures.push("package.json db:migrate:controlled script is missing or wrong");
}
if (scripts["db:migrate:verify"] !== "bun scripts/migrate-production.ts verify") {
  failures.push("package.json db:migrate:verify script is missing or wrong");
}
if (!existsSync("bun.lock")) failures.push("bun.lock is required for frozen installs");

const dockerfile = "Dockerfile.vercel";
requireContains(dockerfile, "scripts/build-production.ts", "container build must use the build-only script");
requireContains(dockerfile, "server.js", "container must run the standalone server");
requireContains(dockerfile, "PORT=80", "Vercel Container Runtime and Docker hosts route to port 80");
requireNotContains(dockerfile, /migrate\s+deploy|migrate-production|build-with-migrations/i, "database migrations must not run during image construction");
requireNotContains(dockerfile, /^\s*(?:ENV|ARG)\s+(?:DIRECT_URL|DATABASE_URL)\b/im, "database credentials must not be embedded in image build config");
requireNotContains(dockerfile, /COPY\s+[^\n]*\.env/i, "environment files must not be copied into the image");

const flyConfig = read("fly.toml");
if (flyConfig) {
  requireContains("fly.toml", 'dockerfile = "Dockerfile.vercel"', "Fly must deploy the standalone image");
  requireContains("fly.toml", "internal_port = 80", "Fly must route to the server on port 80");
  requireContains("fly.toml", 'auto_stop_machines = "off"', "production needs one always-on Machine for the in-process scheduler");
  requireContains("fly.toml", 'path = "/api/health"', "Fly must health-check the database-backed health route");
}

const dockerignore = read(".dockerignore");
if (dockerignore && /\r/.test(dockerignore)) {
  failures.push(".dockerignore must use LF line endings; CRLF makes Docker ignore rules ineffective");
}
if (dockerignore && !/(?:^|\n)\.env(?:\s|$)/.test(dockerignore)) {
  failures.push(".dockerignore must exclude .env");
}
if (dockerignore && !/(?:^|\n)\.env\.\*/.test(dockerignore)) {
  failures.push(".dockerignore must exclude .env.*");
}
if (dockerignore && !/(?:^|\n)node_modules(?:\s|$)/.test(dockerignore)) {
  failures.push(".dockerignore must exclude node_modules");
}
if (dockerignore && !/(?:^|\n)\.next(?:\s|$)/.test(dockerignore)) {
  failures.push(".dockerignore must exclude .next");
}

requireNotContains("scripts/build-production.ts", /prisma\s+migrate|migrate-production|new\s+PrismaClient|new\s+Client/i, "production build must be database-free");

const vercelConfigText = read("vercel.json");
if (vercelConfigText) {
  try {
    const vercelConfig = JSON.parse(vercelConfigText) as {
      git?: { deploymentEnabled?: boolean | Record<string, boolean> };
    };
    const enabled = vercelConfig.git?.deploymentEnabled;
    if (enabled !== false && (!enabled || typeof enabled !== "object" || enabled.main !== false)) {
      failures.push("vercel.json git.deploymentEnabled.main must be false; the Vercel release job owns production deployments");
    }
  } catch {
    failures.push("vercel.json is not valid JSON");
  }
}

const nextConfig = read("next.config.ts");
if (nextConfig) {
  if (!/deploymentId/.test(nextConfig)) {
    failures.push("next.config.ts must configure deploymentId from NEXT_DEPLOYMENT_ID");
  }
  if (!/BUILD_STANDALONE/.test(nextConfig) || !/standalone/.test(nextConfig)) {
    failures.push("next.config.ts must enable standalone output for the container image");
  }
}

const migrationsDir = "prisma/migrations";
const destructivePatterns: Array<{ label: string; pattern: RegExp }> = [
  { label: "DROP TABLE/COLUMN/SCHEMA/TYPE", pattern: /\bDROP\s+(?:TABLE|COLUMN|SCHEMA|TYPE)\b/i },
  { label: "TRUNCATE", pattern: /\bTRUNCATE\b/i },
  { label: "RENAME", pattern: /\bRENAME\s+(?:TO|COLUMN)\b/i },
  { label: "ALTER COLUMN TYPE", pattern: /\bALTER\s+COLUMN\b[\s\S]{0,200}?\bTYPE\b/i },
  { label: "ALTER COLUMN SET NOT NULL", pattern: /\bALTER\s+COLUMN\b[\s\S]{0,200}?\bSET\s+NOT\s+NULL\b/i },
];
if (!existsSync(migrationsDir)) {
  failures.push("prisma/migrations is missing");
} else {
  const directories = readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  for (const directory of directories) {
    const file = `${migrationsDir}/${directory}/migration.sql`;
    if (!existsSync(file)) continue;
    const raw = readFileSync(file, "utf8");
    const sql = raw.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
    const found = destructivePatterns.filter(({ pattern }) => pattern.test(sql)).map(({ label }) => label);
    if (found.length === 0) continue;
    if (raw.includes("-- pz:contract-phase")) {
      notes.push(`${directory}: destructive contract phase explicitly marked (${found.join(", ")})`);
    } else {
      failures.push(
        `${file} contains destructive SQL (${found.join(", ")}); use expand-and-contract across releases and mark an approved contract migration with -- pz:contract-phase`,
      );
    }
  }
}

const explicitDeploymentId = (process.env.NEXT_DEPLOYMENT_ID ?? "").trim();
if (explicitDeploymentId && (!/^[a-zA-Z0-9_-]{1,32}$/.test(explicitDeploymentId) || explicitDeploymentId.startsWith("dpl_"))) {
  failures.push("NEXT_DEPLOYMENT_ID must be 1-32 characters of [a-zA-Z0-9_-] and must not start with dpl_");
}

for (const note of notes) console.log(`Compatibility note: ${note}`);
if (failures.length > 0) {
  console.error("Deployment compatibility validation failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log("Deployment compatibility validation passed.");
