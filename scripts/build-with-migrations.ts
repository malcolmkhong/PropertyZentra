/**
 * [INPUT]: depends on Prisma CLI, Next.js CLI and Node filesystem APIs
 * [OUTPUT]: runs production migrations when deployed, then builds the standalone app
 * [POS]: Vercel container and GitHub build entry point; keeps migrations tied to the app deploy
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync } from "node:fs";

function run(command: string, args: string[]): void {
  const result = spawnSync(command, args, { stdio: "inherit", shell: process.platform === "win32" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

// Vercel Production uses VERCEL_ENV=production. Preview/dev builds do not touch the DB.
// DIRECT_URL is defined in prisma/schema.prisma and must be set in Vercel Production.
if (process.env.VERCEL_ENV === "production") {
  if (!process.env.DIRECT_URL) {
    console.error("DIRECT_URL is required to run production migrations");
    process.exit(1);
  }
  console.log("Applying production database migrations with DIRECT_URL");
  run("bunx", ["prisma", "migrate", "deploy"]);
}

run("bunx", ["next", "build"]);
if (existsSync(".next/static")) cpSync(".next/static", ".next/standalone/.next/static", { recursive: true });
if (existsSync("public")) cpSync("public", ".next/standalone/public", { recursive: true });
