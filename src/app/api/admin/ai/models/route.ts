import { NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { normalizeCloudflareModel } from "@/lib/ai/discovery/cloudflare-workers-ai";
import { listModelCatalogue, syncModelCatalogue } from "@/lib/ai/discovery/pricing-sync";

export const dynamic = "force-dynamic";

/** GET /api/admin/ai/models — model catalogue rows from DB. */
export async function GET() {
  const { error } = await requireAdminFresh();
  if (error) return error;
  return NextResponse.json({ models: await listModelCatalogue() });
}

/** POST /api/admin/ai/models/sync — real Cloudflare discovery; fails closed without keys. */
export async function POST() {
  const { error } = await requireAdminFresh();
  if (error) return error;
  const result = await syncModelCatalogue();
  return NextResponse.json(result, { status: result.error ? 400 : 200 });
}

/** POST /api/admin/ai/models/normalize — pure preview for admin/testing; no DB writes. */
export async function PUT(req: Request) {
  const { error } = await requireAdminFresh();
  if (error) return error;
  const body = (await req.json().catch(() => ({}))) as { result?: unknown };
  const raw = Array.isArray(body.result) ? body.result : [];
  const models = raw.map((item) => normalizeCloudflareModel(item as any)).filter(Boolean);
  return NextResponse.json({ models });
}
