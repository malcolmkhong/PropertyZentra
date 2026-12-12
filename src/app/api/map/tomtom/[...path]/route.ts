import { NextRequest, NextResponse } from "next/server";
import { readTomTomKey } from "@/lib/map/tomtom/server";
import { stripTomTomApiKey } from "@/lib/map/tomtom/sanitize";

export const dynamic = "force-dynamic";

/**
 * GET /api/map/tomtom/<path> — the TomTom proxy.
 *
 * The TomTom Maps SDK runs in proxy-credentials mode: the browser talks to this
 * route with NO key, and this route injects the server-side key. That is why the
 * key never reaches client code.
 *
 * Only read-only TomTom endpoints are allowed, and only from TomTom's own hosts.
 */
const ALLOWED_PREFIXES = [
  "/maps/orbis/", // vector styles, tiles, glyphs, sprites, traffic layers
  "/traffic/services/", // traffic flow + incidents
  "/routing/",
  "/search/",
];

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const suffix = "/" + path.join("/");

  if (!ALLOWED_PREFIXES.some((prefix) => suffix.startsWith(prefix))) {
    return NextResponse.json({ error: "Not allowed" }, { status: 404 });
  }

  const key = await readTomTomKey();
  if (!key) {
    return NextResponse.json({ error: "TomTom API key is not configured" }, { status: 503 });
  }

  const target = new URL(`https://api.tomtom.com${suffix}`);
  for (const [name, value] of req.nextUrl.searchParams) {
    if (name !== "key") target.searchParams.set(name, value);
  }
  target.searchParams.set("key", key);

  try {
    const upstream = await fetch(target, { headers: { "accept-encoding": "gzip, deflate, br" }, cache: "no-store" });
    if (!upstream.ok) {
      return NextResponse.json({ error: `TomTom ${upstream.status}` }, { status: upstream.status });
    }
    const contentType = upstream.headers.get("content-type") ?? "application/octet-stream";

    if (contentType.includes("json")) {
      const body = stripTomTomApiKey(await upstream.text());
      return new NextResponse(body, {
        status: 200,
        headers: {
          "content-type": contentType,
          // styles and other JSON documents are versioned — let the browser keep them
          "cache-control": "public, max-age=86400, stale-while-revalidate=604800",
          "x-content-type-options": "nosniff",
        },
      });
    }

    const body = await upstream.arrayBuffer();
    // Tiles carry live traffic and must stay fresh; sprites and fonts never change.
    const immutable = /\/assets\//.test(suffix);
    return new NextResponse(body, {
      status: 200,
      headers: {
        "content-type": contentType,
        "cache-control": immutable
          ? "public, max-age=86400, stale-while-revalidate=604800"
          : "public, max-age=60, stale-while-revalidate=600",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    console.error("GET /api/map/tomtom proxy failed:", error);
    return NextResponse.json({ error: "TomTom request failed" }, { status: 502 });
  }
}
