/**
 * [INPUT]: depends on Prisma Client, the Postgres driver adapter and DATABASE_URL when the first query runs
 * [OUTPUT]: provides the shared lazy Prisma database client for all application code
 * [POS]: core database module; uses the pooled Neon URL, defers env validation so CI builds need no database, and avoids shipping Prisma's native query engine
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

let client: PrismaClient | undefined = globalForPrisma.prisma;

function getConnectionString(): string {
  const configured = (process.env.DATABASE_URL ?? "").trim();
  if (configured) return configured;
  // Next.js imports route modules during `next build`; schema inspection needs a valid URL string but no connection.
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return "postgresql://build:build@127.0.0.1:5432/build";
  }
  throw new Error("DATABASE_URL is required");
}

function getClient(): PrismaClient {
  if (client) return client;
  client = new PrismaClient({
    adapter: new PrismaPg({ connectionString: getConnectionString() }),
    log: ["error"],
  });
  if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = client;
  return client;
}

export const db = new Proxy({} as PrismaClient, {
  get(_target, property) {
    const instance = getClient();
    const value = Reflect.get(instance, property, instance);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
