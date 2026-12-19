/**
 * [INPUT]: depends on admin session, provider model refresh service, Cloudflare catalogue discovery and Prisma catalogue rows
 * [OUTPUT]: exports GET/POST/PUT/PATCH /api/admin/ai/models for provider model refresh and Cloudflare catalogue management
 * [POS]: dual-mode admin model endpoint; POST with providerId refreshes that provider, POST without body syncs the catalogue
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { auditLog } from "@/lib/core/audit";
import { normalizeCloudflareModel } from "@/lib/ai/discovery/cloudflare-workers-ai";
import { listModelCatalogue, syncModelCatalogue } from "@/lib/ai/discovery/pricing-sync";
import { refreshAiModels, ModelRefreshError } from "@/lib/services/ai-models";
import { db } from "@/lib/core/db";

export const dynamic = "force-dynamic";

/** GET /api/admin/ai/models — model catalogue rows from DB. */
export async function GET() {
  const { error } = await requireAdminFresh();
  if (error) return error;
  return NextResponse.json({ models: await listModelCatalogue() });
}

/**
 * POST /api/admin/ai/models — two explicit modes:
 * - body { providerId } → refresh that configured provider's own model list (Settings → AI provider)
 * - no body → sync the Cloudflare model catalogue (Admin → AI Models dashboard)
 */
export async function POST(req: Request) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const body = (await req.json().catch(() => ({}))) as { providerId?: unknown };
  if (typeof body.providerId === "string" && body.providerId.trim()) {
    try {
      const refresh = await refreshAiModels(body.providerId.trim(), { id: user.id, name: user.name });
      return NextResponse.json({ ok: true, ...refresh });
    } catch (e) {
      if (e instanceof ModelRefreshError) return NextResponse.json({ error: e.message, kind: e.kind }, { status: e.status });
      return NextResponse.json({ error: e instanceof Error ? e.message : "Model fetch failed" }, { status: 400 });
    }
  }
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
  const { user, error } = await requireAdminFresh();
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
  await auditLog({ source: "admin", action: "update", message: `AI model catalogue updated by ${user.name}`, meta: { id, fields: Object.keys(data), ...data } });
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
