import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/server/session";
import { currentAiIncident } from "@/lib/ai/ai-incident";

export const dynamic = "force-dynamic";

// GET /api/admin/ai-incident — the open AI incident for the red admin banner (SMALL-GAPS G14):
// { incident: null | { id, cause, startedAt (ISO), affectedUsers, lastError? } }. Admins only.
export async function GET() {
  const { error } = await requireAdmin();
  if (error) return error;
  return NextResponse.json({ incident: await currentAiIncident() });
}
