import { NextRequest, NextResponse } from "next/server";
import { evaluateApiRequest } from "@/lib/api/gate";

/**
 * THE CENTRAL API PROXY — Next.js 16 proxy (formerly middleware).
 *
 * Every request under /api/v1/* passes through evaluateApiRequest() before
 * reaching any route handler. This is what makes the platform "auto-detect":
 * new /api/v1/{resource} endpoints are authenticated, subscription-gated,
 * scope-checked, rate-limited and audited with ZERO per-route code.
 *
 * Runs on the Node.js runtime (Prisma access). The resolved identity is
 * forwarded to handlers via x-propertyzentra-* request headers — always overwritten
 * here, so external callers cannot forge them.
 */
export const config = {
  // Next.js 16: the proxy always runs on the Node.js runtime (no config needed),
  // which is what allows the gate to use Prisma directly.
  matcher: "/api/v1/:path*",
};

export async function proxy(req: NextRequest) {
  const result = await evaluateApiRequest(req);
  if (result.response) return result.response;

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-propertyzentra-key-id", result.context.keyId);
  requestHeaders.set("x-propertyzentra-owner-id", result.context.ownerId);
  requestHeaders.set("x-propertyzentra-owner-type", result.context.ownerType);
  requestHeaders.set("x-propertyzentra-scopes", result.context.scopes);

  const res = NextResponse.next({ request: { headers: requestHeaders } });
  for (const [k, v] of Object.entries(result.context.responseHeaders)) {
    res.headers.set(k, v);
  }
  return res;
}
