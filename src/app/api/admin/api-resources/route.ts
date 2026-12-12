import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { API_SCOPE_CATALOG } from "@/lib/api/registry";
import { setResourceEnabled } from "@/lib/api/resource-state";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/api-resources — globally enable/disable a v1 API resource.
 *
 * Body: { resource: string, enabled: boolean }
 *
 * Disabled resources are rejected by the central gate for ALL keys (ADMIN
 * included) with 403 RESOURCE_DISABLED and are hidden from the /api/v1
 * discovery listing. Takes effect immediately (gate cache TTL: 5s).
 */
export async function POST(req: NextRequest) {
  const { error, user: admin } = await requireAdminFresh();
  if (error) return error;

  try {
    const body = (await req.json()) as { resource?: string; enabled?: boolean };

    const resource = (body.resource || "").trim();
    const known = API_SCOPE_CATALOG.some((r) => r.resource === resource);
    if (!resource || !known) {
      return NextResponse.json(
        { error: `Unknown resource "${resource}". Known: ${API_SCOPE_CATALOG.map((r) => r.resource).join(", ")}.` },
        { status: 400 },
      );
    }
    if (typeof body.enabled !== "boolean") {
      return NextResponse.json({ error: "enabled must be a boolean." }, { status: 400 });
    }

    const disabledResources = await setResourceEnabled(resource, body.enabled);
    console.log(
      `[api-resources] ${admin.email} ${body.enabled ? "enabled" : "disabled"} resource "${resource}"`,
    );

    return NextResponse.json({ resource, enabled: body.enabled, disabledResources });
  } catch (err) {
    console.error("POST /api/admin/api-resources failed:", err);
    return NextResponse.json({ error: "Failed to update resource state." }, { status: 500 });
  }
}
