/**
 * [INPUT]: depends on auth guard, UPLOAD_MAX_BYTES, UPLOAD_FILES_PER_REQUEST, r2Configured() and saveWebpUpload()
 * [OUTPUT]: multipart POST upload handler with pre-buffer count/type/size/storage gates and central error mapping
 * [POS]: agent listing photo upload boundary; blocks invalid files before arrayBuffer() work and records storage:r2 outcomes
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { saveWebpUpload } from "@/lib/media/media";
import { UPLOAD_FILES_PER_REQUEST, UPLOAD_MAX_BYTES } from "@/lib/media/media-rules";
import { r2Configured } from "@/lib/storage/r2";
import { serviceErrorBody } from "@/lib/core/validation";
import { requireVerifiedAgent } from "@/lib/auth/server/session";
import { auditLog } from "@/lib/core/audit";

export const dynamic = "force-dynamic";

/**
 * POST /api/agent/uploads — listing photo upload (multipart "file" fields, up to
 * UPLOAD_FILES_PER_REQUEST per request; the photo picker sends larger selections in batches).
 * Every file must already be WebP (client converts) and <= 2 MB.
 * 200 -> { urls: ["/api/media/..."] }
 */
export async function POST(req: NextRequest) {
  const { user, error } = await requireVerifiedAgent();
  if (error) return error;

  try {
    const form = await req.formData();
    const files = form.getAll("file").filter((f): f is File => f instanceof File);
    if (files.length === 0) {
      return NextResponse.json({ error: "At least one file is required." }, { status: 400 });
    }
    if (files.length > UPLOAD_FILES_PER_REQUEST) {
      return NextResponse.json({ error: `Upload up to ${UPLOAD_FILES_PER_REQUEST} images at a time.`, code: "TOO_MANY_FILES", stage: "input" }, { status: 400 });
    }
    const badType = files.find((file) => file.type && file.type !== "image/webp");
    if (badType) return NextResponse.json({ error: `"${badType.name}" must be a WebP image.`, code: "INVALID_FILE_TYPE", stage: "input" }, { status: 415 });
    const tooBig = files.find((file) => file.size > UPLOAD_MAX_BYTES);
    if (tooBig) return NextResponse.json({ error: `"${tooBig.name}" exceeds the 2 MB limit.`, code: "FILE_TOO_LARGE", stage: "input" }, { status: 413 });
    if (!r2Configured()) {
      return NextResponse.json({ error: "Cloudflare R2 media storage is not configured", code: "STORAGE_NOT_CONFIGURED", stage: "storage" }, { status: 503 });
    }

    const urls: string[] = [];
    for (const file of files) {
      const name = `listing-${user.id.slice(-8)}-${Date.now()}-${urls.length}.webp`;
      urls.push(await saveWebpUpload(new Uint8Array(await file.arrayBuffer()), name, `"${file.name}"`));
    }

    await auditLog({
      source: "agent",
      action: "listing_photo_upload",
      message: `${urls.length} listing photo(s) uploaded`,
      meta: { agentId: user.id, urls },
    });

    return NextResponse.json({ urls });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("POST /api/agent/uploads failed:", err);
    return NextResponse.json({ error: "Upload failed. Please try again." }, { status: 500 });
  }
}
