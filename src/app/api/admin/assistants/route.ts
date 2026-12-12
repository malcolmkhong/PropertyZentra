import { NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { readAdminAssistants } from "@/lib/ai/assistants/store";

export const dynamic = "force-dynamic";

// GET /api/admin/assistants — the three assistant profiles with their tools (and the permission
// matrix decision of each), every model an admin can allow (with platform prices) and 30-day usage
export async function GET() {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    return NextResponse.json(await readAdminAssistants());
  } catch (e) {
    console.error("GET /api/admin/assistants", e);
    return NextResponse.json({ error: "Failed to load the assistants" }, { status: 500 });
  }
}