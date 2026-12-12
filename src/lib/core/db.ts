import path from "path";
import { existsSync } from "fs";
import { PrismaClient } from '@prisma/client'

/**
 * Resolve the SQLite datasource location in a machine-independent way.
 *
 * Deployment builders and runtime containers do not always share the same
 * working directory — and may not ship a .env file at all. This helper:
 *   1. discovers the project root (the directory holding prisma/schema.prisma),
 *   2. rewrites RELATIVE `file:` URLs to absolute paths anchored at the
 *      schema directory (<root>/prisma), matching Prisma's own CLI semantics,
 *   3. falls back to `file:../db/custom.db` when DATABASE_URL is unset.
 */
function findProjectRoot(): string {
  let dir = process.cwd();
  for (let i = 0; i < 6 && dir !== path.dirname(dir); i++) {
    if (existsSync(path.join(dir, "prisma", "schema.prisma"))) return dir;
    dir = path.dirname(dir);
  }
  return process.cwd();
}

function normalizeDatabaseUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  if (!raw.startsWith("file:")) return raw; // non-sqlite URLs are handled by Prisma itself
  const target = raw.slice("file:".length);
  if (path.isAbsolute(target)) return raw;
  const schemaDir = path.join(findProjectRoot(), "prisma");
  return `file:${path.resolve(schemaDir, target)}`;
}

process.env.DATABASE_URL =
  normalizeDatabaseUrl(process.env.DATABASE_URL) ??
  normalizeDatabaseUrl("file:../db/custom.db") ??
  "file:../db/custom.db";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: ['error'],
    ...(process.env.DIRECT_URL ? { datasources: { db: { url: process.env.DIRECT_URL } } } : {}),
  })

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
