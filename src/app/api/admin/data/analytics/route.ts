/**
 * [INPUT]: depends on requireAdminFresh from @/lib/auth/server/session and getOwnerAnalytics from @/features/owner-analytics
 * [OUTPUT]: GET /api/admin/data/analytics — the owner analytics payload
 * [POS]: admin-only read of platform counters; it never writes and never returns personal data
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { ANALYTICS_RANGE_KEYS, getOwnerAnalytics, type AnalyticsRangeKey } from "@/features/owner-analytics";

export const dynamic = "force-dynamic";

function parseRange(value: string | null): AnalyticsRangeKey {
  return ANALYTICS_RANGE_KEYS.includes(value as AnalyticsRangeKey) ? (value as AnalyticsRangeKey) : "30d";
}

/** GET /api/admin/data/analytics?range=7d|30d|90d|all — platform counters for the owner dashboard. */
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;

  try {
    const range = parseRange(req.nextUrl.searchParams.get("range"));
    const payload = await getOwnerAnalytics(range);
    return NextResponse.json(payload);
  } catch (e) {
    console.error("GET /api/admin/data/analytics", e);
    return NextResponse.json({ error: "Failed to load owner analytics" }, { status: 500 });
  }
}
