import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";

export const dynamic = "force-dynamic";

const MAX_BYTES = 2 * 1024 * 1024; // 2 MB — matches the limit shown on the upload UI
const KINDS = ["primary", "secondary"] as const;
type Kind = (typeof KINDS)[number];

/**
 * WebP magic bytes: "RIFF" .... "WEBP"
 * The client converts any PNG/JPG/etc. to WebP before uploading; this check
 * guarantees nothing but a real WebP ever lands in public/uploads.
 */
function isWebp(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const webp = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  return riff === "RIFF" && webp === "WEBP";
}

// POST /api/admin/uploads/hero — multipart { file: webp, kind: primary|secondary }
export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;

  try {
    const form = await req.formData();
    const file = form.get("file");
    const kindRaw = String(form.get("kind") ?? "");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "file field is required" }, { status: 400 });
    }
    if (!KINDS.includes(kindRaw as Kind)) {
      return NextResponse.json({ error: `kind must be one of: ${KINDS.join(", ")}` }, { status: 400 });
    }
    const kind = kindRaw as Kind;

    if (file.size === 0) {
      return NextResponse.json({ error: "Uploaded file is empty" }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: `WebP output exceeds the 2 MB limit (${(file.size / 1024 / 1024).toFixed(2)} MB). Try a smaller source image.` },
        { status: 413 },
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!isWebp(bytes)) {
      return NextResponse.json({ error: "Only WebP images are accepted — the upload pipeline must convert first" }, { status: 415 });
    }

    const dir = path.join(process.cwd(), "public", "uploads");
    await mkdir(dir, { recursive: true });
    const name = `hero-${kind}-${Date.now()}.webp`;
    await writeFile(path.join(dir, name), bytes);

    const url = `/uploads/${name}`;

    await db.systemLog.create({
      data: {
        level: "AUDIT",
        source: "admin",
        action: "hero_image_upload",
        message: `Hero image uploaded for ${kind}`,
        meta: JSON.stringify({
          kind,
          url,
          bytes: file.size,
          originalName: file.name,
          by: user.name,
        }),
      },
    });

    return NextResponse.json({ ok: true, url, bytes: file.size });
  } catch (e) {
    console.error("POST /api/admin/uploads/hero", e);
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}
