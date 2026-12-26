/**
 * [INPUT]: depends on the Next.js CLI, Node filesystem/child_process APIs, and the git, GITHUB_SHA, VERCEL_GIT_COMMIT_SHA or GIT_COMMIT_SHA build identity
 * [OUTPUT]: builds the standalone Next.js server, copies public and static assets, and prints the build identity
 * [POS]: production container build entry point for Dockerfile.vercel and CI build validation; it never runs migrations or opens a database connection
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync } from "node:fs";

const NEXT_DEPLOYMENT_ID_PATTERN = /^[a-zA-Z0-9_-]{1,32}$/;

function run(command: string, args: string[], env: NodeJS.ProcessEnv): void {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    env,
    shell: process.platform === "win32",
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

function readCommitSha(): string | undefined {
  const fromEnv = (process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.GITHUB_SHA ?? process.env.GIT_COMMIT_SHA ?? "").trim();
  if (fromEnv) return fromEnv;
  const result = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" });
  const sha = result.status === 0 ? result.stdout.trim() : "";
  return sha || undefined;
}

const env: NodeJS.ProcessEnv = {
  ...process.env,
  BUILD_STANDALONE: "1",
  NEXT_TELEMETRY_DISABLED: "1",
};
// The container build and CI validation must never receive database credentials.
delete env.DATABASE_URL;
delete env.DIRECT_URL;

const commitSha = readCommitSha();
const explicitDeploymentId = (env.NEXT_DEPLOYMENT_ID ?? "").trim();
if (explicitDeploymentId) {
  if (!NEXT_DEPLOYMENT_ID_PATTERN.test(explicitDeploymentId) || explicitDeploymentId.startsWith("dpl_")) {
    console.error("NEXT_DEPLOYMENT_ID must be 1-32 characters of [a-zA-Z0-9_-] and must not start with dpl_");
    process.exit(1);
  }
} else if (env.VERCEL !== "1" && commitSha) {
  // Vercel-managed builds receive their deployment ID from Vercel. Local and CI builds
  // use a stable commit-derived ID for the Next.js deploymentId config.
  env.NEXT_DEPLOYMENT_ID = `pz-${commitSha.slice(0, 12)}`;
}

console.log(
  `Building standalone production output (commit=${commitSha ?? "unknown"}, deploymentId=${env.NEXT_DEPLOYMENT_ID ?? "vercel-managed"})`,
);

run("bunx", ["next", "build"], env);

if (!existsSync(".next/standalone")) {
  console.error("Standalone output was not produced at .next/standalone");
  process.exit(1);
}
if (existsSync(".next/static")) {
  mkdirSync(".next/standalone/.next", { recursive: true });
  cpSync(".next/static", ".next/standalone/.next/static", { recursive: true, force: true });
}
if (existsSync("public")) {
  cpSync("public", ".next/standalone/public", { recursive: true, force: true });
}

console.log("Standalone build complete: .next/standalone");
