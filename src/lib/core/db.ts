/**
 * [INPUT]: depends on Prisma Client, the Postgres driver adapter and DATABASE_URL
 * [OUTPUT]: provides the shared Prisma database client for all application code
 * [POS]: core database module; uses the pooled Neon URL and avoids shipping Prisma's native query engine
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const connectionString = (process.env.DATABASE_URL ?? "").trim();
if (!connectionString) throw new Error("DATABASE_URL is required");

const adapter = new PrismaPg({ connectionString });

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
    log: ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
