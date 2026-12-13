import { NextResponse } from "next/server";
import { API_SCOPE_CATALOG } from "@/lib/api/registry";
import { getDisabledResources } from "@/lib/api/resource-state";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1 — public discovery endpoint (no key required).
 * AI agents and partner developers hit this first to learn the API surface.
 * The resource list is generated from the central registry, so new resources
 * appear here automatically. Resources disabled in the Admin Console are
 * hidden from this listing.
 */
export async function GET() {
  const disabled = await getDisabledResources();
  return NextResponse.json({
    data: {
      name: "PropertyZentra Public API",
      version: "v1",
      auth: {
        scheme: "Bearer",
        header: "Authorization: Bearer <API key>",
        issuance: "API keys are issued via the PropertyZentra Admin Console.",
        billing:
          "USER and AGENT keys require an active paid subscription (HTTP 402 otherwise). ADMIN keys are exempt from subscription and rate limiting.",
        rateLimit: "120 requests/minute per key (USER/AGENT); unlimited for ADMIN.",
      },
      resources: API_SCOPE_CATALOG.filter((r) => !disabled.includes(r.resource)).map((r) => ({
        resource: r.resource,
        description: r.description,
        endpoints: {
          list: `/api/v1/${r.resource}`,
          scopes: { read: `${r.resource}:read`, write: `${r.resource}:write` },
        },
      })),
      errors: {
        format: "{ \"error\": { \"code\": string, \"message\": string } }",
        codes: {
          UNAUTHORIZED: 401,
          INVALID_API_KEY: 401,
          ACCOUNT_INACTIVE: 403,
          OWNER_TYPE_MISMATCH: 403,
          AGENT_NOT_APPROVED: 403,
          SCOPE_DENIED: 403,
          RESOURCE_DISABLED: 403,
          SUBSCRIPTION_REQUIRED: 402,
          RATE_LIMITED: 429,
        },
      },
    },
    meta: { generatedAt: new Date().toISOString() },
  });
}
