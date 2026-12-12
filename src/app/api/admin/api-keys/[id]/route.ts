import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { revokeApiKey } from "@/lib/services/api-keys";
import { serviceErrorBody } from "@/lib/services/service-utils";

export const dynamic = "force-dynamic";

/**
 * DELETE /api/admin/api-keys/[id] — revoke a key (soft delete; rules in revokeApiKey,
 * src/lib/services/api-keys.ts). Takes effect on the very next request. Idempotent.
 */
export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { error, user: admin } = await requireAdminFresh();
  if (error) return error;

  try {
    const { id } = await ctx.params;
    await revokeApiKey(id, { id: admin.id, name: admin.name });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("DELETE /api/admin/api-keys/[id] failed:", err);
    return NextResponse.json({ error: "Failed to revoke API key." }, { status: 500 });
  }
}