/**
 * [INPUT]: no runtime dependencies; reads pathname strings from the browser router
 * [OUTPUT]: exports normalizeAnalyticsPath, isAnalyticsPath and isReplayPath
 * [POS]: route policy for the client analytics gateway; public pages are tracked, private portals and auth/payment flows are never sent or recorded
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

const EXCLUDED_PREFIXES = [
  "/admin",
  "/account",
  "/agent",
  "/api",
  "/login",
  "/register",
  "/auth",
  "/checkout",
  "/payment",
];

export function normalizeAnalyticsPath(input: string): string {
  const clean = (input || "/").split("?")[0].split("#")[0];
  if (!clean.startsWith("/")) return "/";
  return clean.length > 1 ? clean.replace(/\/+$/, "") || "/" : clean;
}

function isExcluded(pathname: string): boolean {
  const path = normalizeAnalyticsPath(pathname).toLowerCase();
  return EXCLUDED_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

/** Public pages eligible for consent-gated pageviews and custom events. */
export function isAnalyticsPath(pathname: string): boolean {
  return !isExcluded(pathname);
}

/** Public pages eligible for masked session replay; same private-route exclusions apply. */
export function isReplayPath(pathname: string): boolean {
  return isAnalyticsPath(pathname);
}
