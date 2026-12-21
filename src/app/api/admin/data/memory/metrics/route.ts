/**
 * [INPUT]: depends on requireAdminFresh from @/lib/auth/server/session and getMemoryMetrics from @/features/memory
 * [OUTPUT]: GET /api/admin/data/memory/metrics?days=30 — aggregated memory quality, retrieval, shadow and eval metrics
 * [POS]: admin-only read of aggregate memory metrics; never returns fact values or writes audit rows
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { getMemoryMetrics } from "@/features/memory";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const raw = req.nextUrl.searchParams.get("days");
    const parsed = raw === null ? undefined : Number(raw);
    const metrics = await getMemoryMetrics({ ...(typeof parsed === "number" && Number.isFinite(parsed) ? { days: parsed } : {}) });
    return NextResponse.json({ metrics });
  } catch (e) {
    console.error("GET /api/admin/data/memory/metrics", e);
    return NextResponse.json({ error: "Failed to load memory metrics" }, { status: 500 });
  }
}
