import { NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { normalizeCloudflareModel } from "@/lib/ai/discovery/cloudflare-workers-ai";
import { listModelCatalogue, syncModelCatalogue } from "@/lib/ai/discovery/pricing-sync";
import { db } from "@/lib/core/db";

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

/** PATCH /api/admin/ai/models — update admin-owned catalogue flags. */
export async function PATCH(req: Request) {
  const { error } = await requireAdminFresh();
  if (error) return error;

  const body = (await req.json().catch(() => ({}))) as {
    id?: unknown;
    isEnabled?: unknown;
    isDefaultFast?: unknown;
    isDefaultStrong?: unknown;
    assignedRoles?: unknown;
  };
  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id) return NextResponse.json({ error: "Model id is required" }, { status: 400 });

  const store = (db as unknown as { aiModelCatalogue?: any }).aiModelCatalogue;
  if (!store) return NextResponse.json({ error: "AI model catalogue table is unavailable" }, { status: 503 });

  const existing = await store.findUnique({ where: { id }, select: { id: true } });
  if (!existing) return NextResponse.json({ error: "Model not found" }, { status: 404 });

  const data: Record<string, unknown> = {};
  if (typeof body.isEnabled === "boolean") data.isEnabled = body.isEnabled;
  if (typeof body.isDefaultFast === "boolean") data.isDefaultFast = body.isDefaultFast;
  if (typeof body.isDefaultStrong === "boolean") data.isDefaultStrong = body.isDefaultStrong;
  if (typeof body.assignedRoles === "string") {
    const roles = body.assignedRoles
      .split(",")
      .map((role) => role.trim().toUpperCase())
      .filter((role) => ["ADMIN", "AGENT", "USER"].includes(role));
    data.assignedRoles = roles.length ? [...new Set(roles)].join(",") : null;
  }
  if (Object.keys(data).length === 0) return NextResponse.json({ error: "No supported field supplied" }, { status: 400 });

  if (data.isDefaultFast === true) {
    await store.updateMany({ where: { id: { not: id }, isDefaultFast: true }, data: { isDefaultFast: false } });
  }
  if (data.isDefaultStrong === true) {
    await store.updateMany({ where: { id: { not: id }, isDefaultStrong: true }, data: { isDefaultStrong: false } });
  }

  const updated = await store.update({ where: { id }, data });
  return NextResponse.json({
    model: {
      id: updated.id,
      providerKey: updated.providerKey,
      modelId: updated.modelId,
      displayName: updated.displayName,
      isEnabled: updated.isEnabled,
      isDefaultFast: updated.isDefaultFast,
      isDefaultStrong: updated.isDefaultStrong,
      assignedRoles: updated.assignedRoles,
    },
  });
}
