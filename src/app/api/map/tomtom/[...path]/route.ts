import { NextRequest, NextResponse } from "next/server";
import { readTomTomKey } from "@/lib/map/tomtom/server";
import { stripTomTomApiKey } from "@/lib/map/tomtom/sanitize";
import {
  getFreshProxyResponse,
  getStaleProxyResponse,
  loadProxyResponse,
  notModified,
  proxyCacheKey,
  proxyCachePolicy,
  refreshStaleResponse,
} from "@/lib/map/tomtom/proxy-cache";

export const dynamic = "force-dynamic";

/**
 * GET /api/map/tomtom/<path> — the TomTom proxy.
 *
 * The TomTom Maps SDK runs in proxy-credentials mode: the browser talks to this
 * route with NO key, and this route injects the server-side key. That is why the
 * key never reaches client code.
 *
 * Only read-only TomTom endpoints are allowed. Responses are cached per instance
 * with singleflight and ETag/304, so panning back to the same tiles does not
 * create another upstream call for every user.
 */
const ALLOWED_PREFIXES = [
  "/maps/orbis/", // vector styles, tiles, glyphs, sprites, traffic layers
  "/traffic/services/", // traffic flow + incidents
  "/routing/",
  "/search/",
];

function proxyHeaders(entry: { contentType: string; etag: string; cacheControl: string }): HeadersInit {
  return {
    "content-type": entry.contentType,
    "cache-control": entry.cacheControl,
    etag: entry.etag,
    "x-content-type-options": "nosniff",
    "x-tomtom-proxy-cache": "HIT",
  };
}

function responseFromCache(entry: { status: number; contentType: string; body: Buffer; etag: string; cacheControl: string }, status = 200): NextResponse {
  return new NextResponse(new Uint8Array(entry.body), { status, headers: proxyHeaders(entry) });
}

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

  const cacheKey = proxyCacheKey(suffix, req.nextUrl.searchParams);
  const policy = proxyCachePolicy(suffix, req.headers.get("accept") ?? "application/octet-stream");
  const ifNoneMatch = req.headers.get("if-none-match");

  const fresh = getFreshProxyResponse(cacheKey);
  if (fresh) {
    if (notModified(fresh, ifNoneMatch)) return new NextResponse(null, { status: 304, headers: proxyHeaders(fresh) });
    return responseFromCache(fresh);
  }

  const stale = getStaleProxyResponse(cacheKey);
  if (stale) {
    // Serve stale immediately to keep pan/zoom responsive; revalidate in the
    // background under a singleflight so many users create only one call.
    void loadProxyResponse(cacheKey, policy, async () => {
      const upstream = await fetch(target, { headers: { "accept-encoding": "gzip, deflate, br" }, cache: "no-store" });
      if (!upstream.ok) {
        refreshStaleResponse(cacheKey, stale, policy);
        throw new Error(`TomTom ${upstream.status}`);
      }
      const contentType = upstream.headers.get("content-type") ?? "application/octet-stream";
      const text = contentType.includes("json") ? stripTomTomApiKey(await upstream.text()) : null;
      return {
        status: upstream.status,
        contentType,
        body: text === null ? Buffer.from(await upstream.arrayBuffer()) : Buffer.from(text),
      };
    }).catch(() => {});
    if (notModified(stale, ifNoneMatch)) return new NextResponse(null, { status: 304, headers: proxyHeaders(stale) });
    return responseFromCache(stale);
  }

  try {
    const entry = await loadProxyResponse(cacheKey, policy, async () => {
      const upstream = await fetch(target, { headers: { "accept-encoding": "gzip, deflate, br" }, cache: "no-store" });
      if (!upstream.ok) throw new Error(`TomTom ${upstream.status}`);
      const contentType = upstream.headers.get("content-type") ?? "application/octet-stream";
      const text = contentType.includes("json") ? stripTomTomApiKey(await upstream.text()) : null;
      return {
        status: upstream.status,
        contentType,
        body: text === null ? Buffer.from(await upstream.arrayBuffer()) : Buffer.from(text),
      };
    });
    if (notModified(entry, ifNoneMatch)) return new NextResponse(null, { status: 304, headers: proxyHeaders(entry) });
    return responseFromCache(entry);
  } catch (error) {
    console.error("GET /api/map/tomtom proxy failed:", error);
    return NextResponse.json({ error: "TomTom request failed" }, { status: 502 });
  }
}
