import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";
import { generateApiKey } from "@/lib/api/keys";
import { API_SCOPE_CATALOG } from "@/lib/api/registry";
import { getDisabledResources } from "@/lib/api/resource-state";

export const dynamic = "force-dynamic";

const OWNER_TYPES = ["USER", "AGENT", "ADMIN"] as const;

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
 * POST /api/admin/api-keys — issue a new key.
 * Body: { ownerType: USER|AGENT|ADMIN, ownerEmail, name, scopes?: string[] | "*" }
 * The plaintext key is returned ONCE and never stored.
 * The owner's account role must match ownerType at issuance; the gate re-checks
 * on every request (a demoted role invalidates the key immediately).
 */
export async function POST(req: NextRequest) {
  const { error, user: admin } = await requireAdminFresh();
  if (error) return error;

  try {
    const body = (await req.json()) as {
      ownerType?: string;
      ownerEmail?: string;
      name?: string;
      scopes?: string[] | string;
    };

    const ownerType = (body.ownerType || "").toUpperCase();
    if (!OWNER_TYPES.includes(ownerType as (typeof OWNER_TYPES)[number])) {
      return NextResponse.json({ error: "ownerType must be USER, AGENT or ADMIN." }, { status: 400 });
    }

    const ownerEmail = (body.ownerEmail || "").trim().toLowerCase();
    if (!ownerEmail) {
      return NextResponse.json({ error: "ownerEmail is required." }, { status: 400 });
    }

    const name = (body.name || "").trim();
    if (!name) {
      return NextResponse.json({ error: "A key name is required." }, { status: 400 });
    }

    const owner = await db.user.findUnique({ where: { email: ownerEmail } });
    if (!owner) {
      return NextResponse.json({ error: `No account found for ${ownerEmail}.` }, { status: 404 });
    }
    if (owner.role !== ownerType) {
      return NextResponse.json(
        { error: `Account ${ownerEmail} has role ${owner.role}, which does not match key type ${ownerType}.` },
        { status: 400 },
      );
    }

    const scopesInput = Array.isArray(body.scopes) ? body.scopes : body.scopes ? [body.scopes] : ["*"];
    const scopes =
      scopesInput.length === 0 || scopesInput.includes("*") ? "*" : scopesInput.join(",");

    const generated = generateApiKey();
    const key = await db.apiKey.create({
      data: {
        name,
        ownerType,
        ownerId: owner.id,
        prefix: generated.prefix,
        hash: generated.hash,
        scopes,
      },
      select: { id: true, name: true, prefix: true, scopes: true, createdAt: true },
    });

    console.log(`[api-keys] ${admin.email} issued ${ownerType} key "${key.name}" (${key.prefix}) for ${ownerEmail}`);
    return NextResponse.json({ key, plaintext: generated.plaintext }, { status: 201 });
  } catch (err) {
    console.error("POST /api/admin/api-keys failed:", err);
    return NextResponse.json({ error: "Failed to create API key." }, { status: 500 });
  }
}
