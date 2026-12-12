import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { removeDemoData, summarizeDemoData } from "@/lib/services/demo-data";
import { DEMO_REMOVAL_CONFIRMATION } from "@/lib/services/demo-data-manifest";
import { errorMessage } from "@/lib/core/api-client";

export const dynamic = "force-dynamic";

/** GET /api/admin/demo-data — how much demo data is still in the database */
export async function GET() {
  const { error } = await requireAdminFresh();
  if (error) return error;
  return NextResponse.json(await summarizeDemoData());
}

/** POST /api/admin/demo-data { confirm: "REMOVE DEMO DATA" } — back up, then delete all demo rows */
export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const body = (await req.json().catch(() => null)) as { confirm?: string } | null;
  if (body?.confirm !== DEMO_REMOVAL_CONFIRMATION) {
    return NextResponse.json({ error: `Type ${DEMO_REMOVAL_CONFIRMATION} to confirm.` }, { status: 400 });
  }
  try {
    const result = await removeDemoData({ id: user.id, name: user.name });
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return NextResponse.json({ error: errorMessage(e, "Failed to remove demo data") }, { status: 500 });
  }
}
