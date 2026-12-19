import { NextRequest, NextResponse } from "next/server";
import { getTrafficFeed } from "@/lib/map/traffic-feed";
import { isTrafficBucket, TRAFFIC_BUCKETS } from "@/lib/map/traffic-buckets";
import { allowMapRequest } from "@/lib/map/public-rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/map/traffic?lat=3.139&lng=101.687&bucket=NOW
 *
 * The browser only talks to this route. It never calls TomTom for map traffic,
 * so 100 visitors in the same 10-minute window share one cached feed.
 */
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
  const bucketParam = params.get("bucket") ?? "NOW";

  if (
    latRaw == null ||
    lngRaw == null ||
    latRaw.trim() === "" ||
    lngRaw.trim() === "" ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180
  ) {
    return NextResponse.json({ error: "Valid lat and lng are required" }, { status: 400 });
  }
  if (!isTrafficBucket(bucketParam)) {
    return NextResponse.json(
      { error: "Unknown traffic bucket", allowed: TRAFFIC_BUCKETS.map((bucket) => bucket.value) },
      { status: 400 },
    );
  }

  try {
    const feed = await getTrafficFeed({ lat, lng, bucket: bucketParam });
    return NextResponse.json(feed, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("[traffic] feed failed:", error);
    return NextResponse.json(
      { error: "Traffic data is temporarily unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
