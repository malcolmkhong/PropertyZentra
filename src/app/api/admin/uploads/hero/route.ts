import { NextRequest, NextResponse } from "next/server";
import { saveWebpUpload } from "@/lib/media/media";
import { serviceErrorBody } from "@/lib/services/service-utils";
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
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "file field is required" }, { status: 400 });
    }
    if (!KINDS.includes(kindRaw as Kind)) {
      return NextResponse.json({ error: `kind must be one of: ${KINDS.join(", ")}` }, { status: 400 });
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
