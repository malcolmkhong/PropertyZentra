/**
 * [INPUT]: depends on readMediaObject and file-name validation from @/lib/media/media
 * [OUTPUT]: GET /api/media/[fileName] returns the stored WebP image with immutable cache headers, or 404/503
 * [POS]: public delivery route for R2-backed media uploads; replaces ephemeral public/uploads writes for runtime uploads
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextResponse } from "next/server";
import { MEDIA_CONTENT_TYPE, isValidMediaFileName, readMediaObject } from "@/lib/media/media";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ fileName: string }> }) {
  const { fileName } = await ctx.params;
  if (!isValidMediaFileName(fileName)) {
    return NextResponse.json({ error: "Media not found" }, { status: 404 });
  }
  try {
    const object = await readMediaObject(fileName);
    if (!object) return NextResponse.json({ error: "Media not found" }, { status: 404 });
    return new Response(Buffer.from(object.body), {
      status: 200,
      headers: {
        "Content-Type": object.contentType || MEDIA_CONTENT_TYPE,
        "Content-Length": String(object.contentLength || object.body.byteLength),
        "Cache-Control": "public, max-age=31536000, immutable",
        ...(object.etag ? { ETag: object.etag } : {}),
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("not configured")) {
      return NextResponse.json({ error: "Media storage is not configured" }, { status: 503 });
    }
    console.error("GET /api/media/[fileName] failed:", error);
    return NextResponse.json({ error: "Failed to load media" }, { status: 500 });
  }
}
