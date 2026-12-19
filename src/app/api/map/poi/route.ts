import { NextRequest, NextResponse } from "next/server";
import { getPropertyPois } from "@/lib/map/tomtom/poi-feed";
import { allowMapRequest } from "@/lib/map/public-rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET /api/map/poi?lat=3.139&lng=101.687 — cached POIs inside property radius. */
export async function GET(req: NextRequest) {
  const rate = allowMapRequest(req);
  if (!rate.allowed) {
    return NextResponse.json({ error: "Too many map requests. Please try again shortly." }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSec) } });
  }
  const params = req.nextUrl.searchParams;
  const latRaw = params.get("lat");
  const lngRaw = params.get("lng");
  const lat = Number(latRaw);
  const lng = Number(lngRaw);
  if (
    latRaw == null || lngRaw == null || !Number.isFinite(lat) || !Number.isFinite(lng) ||
    Math.abs(lat) > 90 || Math.abs(lng) > 180
  ) {
    return NextResponse.json({ error: "Valid lat and lng are required" }, { status: 400 });
  }
  try {
    const feed = await getPropertyPois({ lat, lng });
    return NextResponse.json(feed, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch {
    return NextResponse.json({ error: "POI data is temporarily unavailable" }, { status: 503 });
  }
}
