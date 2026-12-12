import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { API_SCOPE_CATALOG } from "@/lib/api/registry";
import { getDisabledResources } from "@/lib/api/resource-state";
import { createApiKey } from "@/lib/services/api-keys";
import { serviceErrorBody } from "@/lib/services/service-utils";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/api-keys — admin console data for the API Keys page:
 * all keys (with owner info), all subscriptions, and the scope catalog.
 */
export async function GET() {
  const { error } = await requireAdminFresh();
  if (error) return error;

  try {
    const [keys, subscriptions, disabledResources] = await Promise.all([
      db.apiKey.findMany({
        orderBy: { createdAt: "desc" },
        take: 200,
        select: {
          id: true,
          name: true,
          ownerType: true,
          ownerId: true,
          prefix: true,
          scopes: true,
          revokedAt: true,
          lastUsedAt: true,
          lastUsedIp: true,
          requestCount: true,
          createdAt: true,
          owner: { select: { name: true, email: true, role: true, status: true, agentStatus: true } },
        },
      }),
      db.apiSubscription.findMany({
        orderBy: { updatedAt: "desc" },
        take: 200,
        select: {
          id: true,
          ownerType: true,
          ownerId: true,
          plan: true,
          status: true,
          startedAt: true,
          expiresAt: true,
          grantedBy: true,
          note: true,
          owner: { select: { name: true, email: true } },
        },
      }),
      getDisabledResources(),
    ]);

    return NextResponse.json({ keys, subscriptions, catalog: API_SCOPE_CATALOG, disabledResources });
  } catch (err) {
    console.error("GET /api/admin/api-keys failed:", err);
    return NextResponse.json({ error: "Failed to load API keys." }, { status: 500 });
  }
}

/**
 * POST /api/admin/api-keys — issue a new key (rules in createApiKey, src/lib/services/api-keys.ts).
 * Body: { ownerType: USER|AGENT|ADMIN, ownerEmail, name, scopes?: string[] | "*" }
 * The plaintext key is returned ONCE and never stored.
 */
export async function POST(req: NextRequest) {
  const { error, user: admin } = await requireAdminFresh();
  if (error) return error;

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const { key, plaintext } = await createApiKey(body, { id: admin.id, name: admin.name });
    return NextResponse.json({ key, plaintext }, { status: 201 });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("POST /api/admin/api-keys failed:", err);
    return NextResponse.json({ error: "Failed to create API key." }, { status: 500 });
  }
}