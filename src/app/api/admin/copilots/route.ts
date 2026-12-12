import { NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";

export const dynamic = "force-dynamic";

// GET /api/admin/copilots — list of registered agents with usage stats
export async function GET() {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const items = await db.aiAgent.findMany({ orderBy: { createdAt: "asc" } });
    return NextResponse.json({ items, total: items.length, page: 1, pageSize: Math.max(items.length, 1) });
  } catch (e) {
    console.error("GET /api/admin/ai-agents", e);
    return NextResponse.json({ error: "Failed to load AI agents" }, { status: 500 });
  }
}
