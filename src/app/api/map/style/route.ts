/**
 * [INPUT]: depends on public-cache settings cache, map setting keys and resolveMapStyle
 * [OUTPUT]: GET returns the resolved public map style as JSON with browser/CDN cache headers
 * [POS]: map settings delivery endpoint; keeps the database query out of the public layout critical path and never exposes the TomTom API key
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { resolveMapStyle, type ResolvedMapStyle } from "@/lib/map/map-providers";

export const dynamic = "force-dynamic";

const getResolvedMapStyle = cachedPublicQuery(
  async (): Promise<ResolvedMapStyle | null> => {
    try {
      const rows = await db.setting.findMany({
        where: { key: { in: ["mapProvider", "mapProviderApiKey"] } },
        select: { key: true, value: true },
      });
      const value = (key: string) => rows.find((row) => row.key === key)?.value ?? "";
      return resolveMapStyle(value("mapProvider"), value("mapProviderApiKey"));
    } catch {
      return null;
    }
  },
  ["public-map-style"],
  { revalidate: 300, tags: [PUBLIC_CACHE_TAGS.settings] },
);

export async function GET() {
  const style = await getResolvedMapStyle();
  if (!style) return NextResponse.json({ error: "Map style unavailable" }, { status: 503 });
  return NextResponse.json(style, {
    headers: { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=300" },
  });
}
