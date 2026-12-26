/**
 * [INPUT]: depends on NextRequest/NextResponse, Prisma db, clientIpFromHeaders from @/lib/core/request-ip, auth permissions, API rule registry, key hashing and resource state
 * [OUTPUT]: exports the /api/v1 request gate: API key auth, account/subscription/scope checks, per-key rate limiting and usage audit
 * [POS]: single choke point for /api/v1 requests run from src/proxy.ts; handlers never repeat key auth, subscription or rate-limit logic
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { clientIpFromHeaders } from "@/lib/core/request-ip";
import { isLicenseVerificationActive } from "@/lib/auth/permissions";
import { resolveApiRule, apiScopeForMethod, type ApiRule } from "./registry";
import { hashApiKey, keyPrefixOf, safeEqualHex } from "./keys";
import { isResourceDisabled } from "./resource-state";

/**
 * THE CENTRAL API GATE — single choke point for every /api/v1/* request.
 *
 * Pipeline: key auth -> account status -> role/ownerType match -> subscription
 * paywall -> scope check -> rate limit -> audit log. Route handlers under
 * /api/v1 never repeat any of this; they only contain business logic.
 *
 * Rules baked in per product decision:
 *   - USER / AGENT keys require an ACTIVE ApiSubscription (paid access) -> 402 otherwise.
 *   - ADMIN keys bypass subscription AND rate limiting entirely ("no blocking").
 *
 * The gate runs inside src/proxy.ts (Node.js runtime) and passes the resolved
 * identity downstream via x-propertyzentra-* request headers, which handlers read
 * with getApiAuth(). External callers cannot spoof these: the proxy always
 * overwrites them.
 */

const RATE_LIMIT_PER_MINUTE = 120;
const WINDOW_MS = 60_000;

/** In-memory sliding window per key (single-instance deployment). */
const rateBuckets = new Map<string, number[]>();
function rateLimit(keyId: string, limit: number) {
  const now = Date.now();
  const recentHits = (rateBuckets.get(keyId) ?? []).filter((t) => now - t < WINDOW_MS);
  recentHits.push(now);
  rateBuckets.set(keyId, recentHits);
  return {
    allowed: recentHits.length <= limit,
    remaining: Math.max(0, limit - recentHits.length),
    resetInSec: Math.max(1, Math.ceil((WINDOW_MS - (now - recentHits[0])) / 1000)),
  };
}

function hasScope(scopes: string, required: string): boolean {
  if (scopes.trim() === "*") return true;
  return scopes.split(",").map((s) => s.trim()).includes(required);
}

function apiError(status: number, code: string, message: string, headers?: Record<string, string>) {
  return NextResponse.json({ error: { code, message } }, { status, headers });
}

export type ApiGateContext = {
  keyId: string;
  ownerId: string;
  ownerType: string;
  scopes: string;
  resource: string;
  /** Headers to attach to the downstream response (rate limit info etc.). */
  responseHeaders: Record<string, string>;
};

export type ApiGateResult =
  | { response: NextResponse; context?: undefined }
  | { response?: undefined; context: ApiGateContext };

export async function evaluateApiRequest(req: NextRequest): Promise<ApiGateResult> {
  const startedAt = Date.now();
  const path = req.nextUrl.pathname;
  const method = req.method.toUpperCase();

  const log = (keyId: string | null, ownerType: string | null, status: number) => {
    // Fire-and-forget: audit failures must never break the gated request.
    try {
      db.apiRequestLog
        .create({
          data: { keyId, ownerType, method, path, status, durationMs: Date.now() - startedAt },
        })
        .catch(() => undefined);
    } catch {
      /* client not ready — skip audit */
    }
  };

  // --- 1. Resolve the resource rule (auto-detect from path) -----------------
  const rule: ApiRule | null = resolveApiRule(path);
  if (!rule) {
    // /api/v1 root = public discovery endpoint, no key required.
    return {
      context: {
        keyId: "",
        ownerId: "",
        ownerType: "PUBLIC",
        scopes: "",
        resource: "",
        responseHeaders: {},
      },
    };
  }

  // --- 1b. Global resource switch (Admin Console can turn resources off) ----
  // Applies to every key, ADMIN included, before any further checks.
  if (await isResourceDisabled(rule.resource)) {
    log(null, "PUBLIC", 403);
    return {
      response: apiError(
        403,
        "RESOURCE_DISABLED",
        `API resource "${rule.resource}" is currently disabled by the platform administrator.`,
      ),
    };
  }

  // --- 2. Extract the bearer key --------------------------------------------
  const authHeader = req.headers.get("authorization") ?? "";
  const bearer = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : null;
  if (!bearer) {
    log(null, null, 401);
    return {
      response: apiError(401, "UNAUTHORIZED", "Missing API key. Pass 'Authorization: Bearer <your key>'."),
    };
  }

  // --- 3. Key lookup (prefix -> timing-safe hash compare) --------------------
  let rows: { id: string; hash: string; scopes: string; ownerType: string; ownerId: string }[] = [];
  try {
    rows = await db.apiKey.findMany({
      where: { prefix: keyPrefixOf(bearer), revokedAt: null },
      select: { id: true, hash: true, scopes: true, ownerType: true, ownerId: true },
    });
  } catch {
    return { response: apiError(500, "GATE_ERROR", "API authentication backend unavailable.") };
  }

  const digest = hashApiKey(bearer);
  const key = rows.find((r) => safeEqualHex(r.hash, digest));
  if (!key) {
    log(null, null, 401);
    return { response: apiError(401, "INVALID_API_KEY", "The API key is invalid or has been revoked.") };
  }

  // --- 4. Owner account must be active, role must still match the key -------
  const owner = await db.user.findUnique({
    where: { id: key.ownerId },
    select: { id: true, role: true, status: true, agentStatus: true, licenseVerificationStatus: true, licenseVerificationExpiresAt: true },
  });
  if (!owner || owner.status !== "ACTIVE") {
    log(key.id, key.ownerType, 403);
    return { response: apiError(403, "ACCOUNT_INACTIVE", "The account owning this API key is inactive or suspended.") };
  }
  if (owner.role !== key.ownerType) {
    log(key.id, key.ownerType, 403);
    return { response: apiError(403, "OWNER_TYPE_MISMATCH", "The account role no longer matches this key's type.") };
  }
  if (key.ownerType === "AGENT" && owner.agentStatus !== "APPROVED") {
    log(key.id, key.ownerType, 403);
    return { response: apiError(403, "AGENT_NOT_APPROVED", "This key belongs to an agent who is not currently approved.") };
  }
  if (key.ownerType === "AGENT" && !isLicenseVerificationActive(owner)) {
    log(key.id, key.ownerType, 403);
    return { response: apiError(403, "LICENSE_VERIFICATION_REQUIRED", "This key belongs to an agent whose LPEPH registration is not verified.") };
  }

  const isAdmin = key.ownerType === "ADMIN";

  // --- 5. Subscription paywall (USER/AGENT paid-only; ADMIN never blocked) --
  if (!isAdmin) {
    const sub = await db.apiSubscription.findUnique({
      where: { ownerId: key.ownerId },
      select: { status: true, expiresAt: true },
    });
    const active = !!sub && sub.status === "ACTIVE" && sub.expiresAt.getTime() > Date.now();
    if (!active) {
      log(key.id, key.ownerType, 402);
      return {
        response: apiError(
          402,
          "SUBSCRIPTION_REQUIRED",
          "API access requires an active paid subscription. Contact the platform administrator to upgrade.",
        ),
      };
    }
  }

  // --- 6. Scope check (ADMIN keys hold full authority) -----------------------
  const requiredScope = apiScopeForMethod(method, rule);
  if (!isAdmin && !hasScope(key.scopes, requiredScope)) {
    log(key.id, key.ownerType, 403);
    return {
      response: apiError(403, "SCOPE_DENIED", `API key is missing the required scope: ${requiredScope}.`),
    };
  }

  // --- 7. Rate limit per key (ADMIN unlimited) -------------------------------
  let responseHeaders: Record<string, string>;
  if (isAdmin) {
    responseHeaders = {
      "X-RateLimit-Limit": "unlimited",
      "X-RateLimit-Remaining": "unlimited",
      "X-RateLimit-Reset": "0",
    };
  } else {
    const rateLimitResult = rateLimit(key.id, RATE_LIMIT_PER_MINUTE);
    responseHeaders = {
      "X-RateLimit-Limit": String(RATE_LIMIT_PER_MINUTE),
      "X-RateLimit-Remaining": String(rateLimitResult.remaining),
      "X-RateLimit-Reset": String(rateLimitResult.resetInSec),
    };
    if (!rateLimitResult.allowed) {
      log(key.id, key.ownerType, 429);
      return {
        response: apiError(
          429,
          "RATE_LIMITED",
          "Rate limit exceeded (120 requests/minute). Retry shortly.",
          { "Retry-After": String(rateLimitResult.resetInSec), ...responseHeaders },
        ),
      };
    }
  }

  // --- 8. Usage counters + audit trail (fire-and-forget) ---------------------
  db.apiKey
    .update({
      where: { id: key.id },
      data: {
        lastUsedAt: new Date(),
        lastUsedIp: clientIpFromHeaders(req.headers, "local"),
        requestCount: { increment: 1 },
      },
    })
    .catch(() => undefined);
  log(key.id, key.ownerType, 200); // status = gate decision (200 = passed)

  return {
    context: {
      keyId: key.id,
      ownerId: key.ownerId,
      ownerType: key.ownerType,
      scopes: key.scopes,
      resource: rule.resource,
      responseHeaders,
    },
  };
}

/**
 * Read the identity resolved by the central gate inside a /api/v1 handler.
 * Safe: the proxy always overwrites these headers, so callers cannot forge them.
 */
export function getApiAuth(req: NextRequest) {
  return {
    keyId: req.headers.get("x-propertyzentra-key-id") ?? "",
    ownerId: req.headers.get("x-propertyzentra-owner-id") ?? "",
    ownerType: req.headers.get("x-propertyzentra-owner-type") ?? "",
    scopes: req.headers.get("x-propertyzentra-scopes") ?? "",
  };
}
