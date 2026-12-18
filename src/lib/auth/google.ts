/**
 * [INPUT]: reads GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET from server env
 * [OUTPUT]: exports isGoogleAuthEnabled for server-rendered auth pages and Better Auth configuration
 * [POS]: single provider-capability check in src/lib/auth; auth pages and better.ts share it
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
export function isGoogleAuthEnabled(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}
