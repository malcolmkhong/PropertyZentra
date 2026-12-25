/**
 * [INPUT]: depends on auth guard, UPLOAD_MAX_BYTES, r2Configured() and saveWebpUpload()
 * [OUTPUT]: multipart POST upload handler with pre-buffer kind/type/size/storage gates and central error mapping
 * [POS]: admin hero upload boundary; blocks invalid files before arrayBuffer() work and records storage:r2 outcomes
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { saveWebpUpload } from "@/lib/media/media";
import { UPLOAD_MAX_BYTES } from "@/lib/media/media-rules";
import { r2Configured } from "@/lib/storage/r2";
import { serviceErrorBody } from "@/lib/core/validation";
import { auditLog } from "@/lib/core/audit";
import { requireAdminFresh } from "@/lib/auth/server/session";

export const dynamic = "force-dynamic";

const KINDS = ["primary", "secondary"] as const;
type Kind = (typeof KINDS)[number];

// POST /api/admin/uploads/hero — multipart { file: webp, kind: primary|secondary } → R2 /api/media URL
export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;

  try {
    const form = await req.formData();
    const file = form.get("file");
    const kindRaw = String(form.get("kind") ?? "");
    if (!KINDS.includes(kindRaw as Kind)) {
      return NextResponse.json({ error: `kind must be one of: ${KINDS.join(", ")}`, code: "INVALID_INPUT", stage: "input" }, { status: 400 });
    }
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "file field is required", code: "REQUIRED_FIELD", stage: "input" }, { status: 400 });
    }
    if (file.type && file.type !== "image/webp") {
      return NextResponse.json({ error: "The hero image must be a WebP file.", code: "INVALID_FILE_TYPE", stage: "input" }, { status: 415 });
    }
    if (file.size > UPLOAD_MAX_BYTES) {
      return NextResponse.json({ error: "The hero image exceeds the 2 MB limit.", code: "FILE_TOO_LARGE", stage: "input" }, { status: 413 });
    }
    if (!r2Configured()) {
      return NextResponse.json({ error: "Cloudflare R2 media storage is not configured", code: "STORAGE_NOT_CONFIGURED", stage: "storage" }, { status: 503 });
    }
    const kind = kindRaw as Kind;

    const url = await saveWebpUpload(new Uint8Array(await file.arrayBuffer()), `hero-${kind}-${Date.now()}.webp`, "The hero image");

    await auditLog({ source: "admin", action: "hero_image_upload", message: `Hero image uploaded for ${kind}`, meta: {
      kind,
      url,
      bytes: file.size,
      originalName: file.name,
      by: user.name,
    } });

    return NextResponse.json({ ok: true, url, bytes: file.size });
  } catch (e) {
    const refused = serviceErrorBody(e);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("POST /api/admin/uploads/hero", e);
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}
