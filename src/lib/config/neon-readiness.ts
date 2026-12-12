/**
 * [INPUT]: reads only DATABASE_URL / DIRECT_URL strings from caller
 * [OUTPUT]: exports Neon migration readiness checks and required command list
 * [POS]: deployment helper; verifies configuration shape without printing secrets
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

export function isNeonPostgresUrl(value: string | undefined): boolean {
  if (!value) return false;
  return /^postgres(?:ql)?:\/\//i.test(value.trim());
}

export function isLocalSqliteUrl(value: string | undefined): boolean {
  if (!value) return false;
  return value.trim().startsWith("file:");
}

export type NeonReadiness = {
  ready: boolean;
  databaseUrl: "neon" | "sqlite" | "missing";
  directUrl: "neon" | "missing";
  problems: string[];
  nextCommands: string[];
};

export function neonReadiness(env: Record<string, string | undefined> = process.env): NeonReadiness {
  const dbUrl = env.DATABASE_URL?.trim() ?? "";
  const direct = env.DIRECT_URL?.trim() ?? "";
  const databaseUrl = isNeonPostgresUrl(dbUrl) ? "neon" : isLocalSqliteUrl(dbUrl) ? "sqlite" : "missing";
  const directUrl = isNeonPostgresUrl(direct) ? "neon" : "missing";
  const problems: string[] = [];
  if (databaseUrl !== "neon") problems.push("DATABASE_URL must be a Neon Postgres URL");
  if (directUrl !== "neon") problems.push("DIRECT_URL must be a Neon Postgres URL");
  return {
    ready: problems.length === 0,
    databaseUrl,
    directUrl,
    problems,
    nextCommands: problems.length === 0
      ? ["bunx prisma validate", "bunx prisma generate", "bunx prisma migrate deploy"]
      : ["Create Neon database", "Set DATABASE_URL to pooled Neon URL", "Set DIRECT_URL to direct Neon URL", "Switch prisma datasource provider to postgresql"],
  };
}
