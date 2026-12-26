/**
 * [INPUT]: depends only on Fetch API Headers
 * [OUTPUT]: exports clientIpFromHeaders(headers, fallback?) for rate limits, auth and API audit
 * [POS]: shared client-IP boundary for proxy deployments (Fly.io, Vercel); prefers Fly-Client-IP and falls back to X-Forwarded-For then X-Real-IP
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
export function clientIpFromHeaders(headers: Headers, fallback = "unknown"): string {
  const flyClientIp = headers.get("fly-client-ip")?.trim();
  if (flyClientIp) return flyClientIp;
  const forwarded = headers.get("x-forwarded-for");
  const firstForwarded = forwarded?.split(",")[0]?.trim();
  if (firstForwarded) return firstForwarded;
  return headers.get("x-real-ip")?.trim() || fallback;
}
