import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { requireAgent } from "@/lib/session";
import { auditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

const MAX_BYTES = 2 * 1024 * 1024; // 2 MB per image
const MAX_FILES = 6; // per request

/**
 * WebP magic bytes: "RIFF" .... "WEBP"
 * The client converts PNG/JPG to WebP before uploading; this check guarantees
 * nothing but a real WebP ever lands in public/uploads.
 */
function isWebp(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const webp = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  return riff === "RIFF" && webp === "WEBP";
}

/**
 * POST /api/agent/uploads — listing photo upload (multipart, up to 6 files).
 * Every file must already be WebP (client converts) and <= 2 MB.
 * 200 -> { urls: ["/uploads/..."] }
 */
export async function POST(req: NextRequest) {
  const { user, error } = await requireAgent();
  if (error) return error;

  try {
    const form = await req.formData();
    const files = form.getAll("file").filter((f): f is File => f instanceof File);
    if (files.length === 0) {
      return NextResponse.json({ error: "At least one file is required." }, { status: 400 });
    }
    if (files.length > MAX_FILES) {
      return NextResponse.json({ error: `Upload up to ${MAX_FILES} images at a time.` }, { status: 400 });
    }

    const dir = path.join(process.cwd(), "public", "uploads");
    await mkdir(dir, { recursive: true });

    const urls: string[] = [];
    for (const file of files) {
      if (file.size === 0) {
        return NextResponse.json({ error: `"${file.name}" is empty.` }, { status: 400 });
      }
      if (file.size > MAX_BYTES) {
        return NextResponse.json(
          { error: `"${file.name}" exceeds the 2 MB limit (${(file.size / 1024 / 1024).toFixed(2)} MB).` },
          { status: 413 }
        );
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!isWebp(bytes)) {
        return NextResponse.json(
          { error: `"${file.name}" is not a valid WebP image — the upload pipeline converts first.` },
          { status: 415 }
        );
      }
      const name = `listing-${user.id.slice(-8)}-${Date.now()}-${urls.length}.webp`;
      await writeFile(path.join(dir, name), bytes);
      urls.push(`/uploads/${name}`);
    }

    await auditLog({
      source: "agent",
      action: "listing_photo_upload",
      message: `${urls.length} listing photo(s) uploaded`,
      meta: { agentId: user.id, urls },
    });

    return NextResponse.json({ urls });
  } catch (err) {
    console.error("POST /api/agent/uploads failed:", err);
    return NextResponse.json({ error: "Upload failed. Please try again." }, { status: 500 });
  }
}
