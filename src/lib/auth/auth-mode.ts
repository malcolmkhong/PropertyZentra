/**
 * [INPUT]: reads server env flags only
 * [OUTPUT]: exports auth mode helpers and expected environment variable names
 * [POS]: migration scaffold between current NextAuth runtime and confirmed Better Auth target
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

export type AuthMode = "nextauth" | "better-auth";

export function authMode(env: Record<string, string | undefined> = process.env): AuthMode {
  return (env.AUTH_MODE ?? "").trim().toLowerCase() === "better-auth" ? "better-auth" : "nextauth";
}

export const BETTER_AUTH_ENV = [
  "BETTER_AUTH_SECRET",
  "BETTER_AUTH_URL",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
] as const;

export function betterAuthConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return BETTER_AUTH_ENV.every((key) => Boolean((env[key] ?? "").trim()));
}
