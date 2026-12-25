/**
 * [INPUT]: depends on admin session, canonical model catalog service, provider model refresh service and Cloudflare discovery
 * [OUTPUT]: exports GET/POST/PUT/PATCH /api/admin/ai/models for canonical catalog listing, provider/catalogue refresh and runtime model controls
 * [POS]: admin model API boundary; GET/PATCH read and control canonical catalog rows used by runtime, assistants and pricing
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { serviceErrorBody } from "@/lib/core/validation";
import { NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { auditLog } from "@/lib/core/audit";
import { normalizeCloudflareModel } from "@/lib/ai/discovery/cloudflare-workers-ai";
import { listModelCatalogue, syncModelCatalogue } from "@/lib/ai/discovery/pricing-sync";
import { updateCatalogModelById } from "@/lib/ai/model-catalog";
import { refreshAiModels, ModelRefreshError } from "@/lib/services/ai-models";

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
      if (e instanceof ModelRefreshError) { const refused = serviceErrorBody(e); if (refused) return NextResponse.json({ ...refused.body, kind: e.kind }, { status: refused.status }); }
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
    isAvailable?: unknown;
    isDefaultFast?: unknown;
    isDefaultStrong?: unknown;
    assignedRoles?: unknown;
  };
  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id) return NextResponse.json({ error: "Model id is required" }, { status: 400 });

  const patch: {
    isEnabled?: boolean;
    isAvailable?: boolean;
    isDefaultFast?: boolean;
    isDefaultStrong?: boolean;
    assignedRoles?: string | null;
  } = {};
  if (typeof body.isEnabled === "boolean") patch.isEnabled = body.isEnabled;
  if (typeof body.isAvailable === "boolean") patch.isAvailable = body.isAvailable;
  if (typeof body.isDefaultFast === "boolean") patch.isDefaultFast = body.isDefaultFast;
  if (typeof body.isDefaultStrong === "boolean") patch.isDefaultStrong = body.isDefaultStrong;
  if (typeof body.assignedRoles === "string") patch.assignedRoles = body.assignedRoles;
  if (Object.keys(patch).length === 0) return NextResponse.json({ error: "No supported field supplied" }, { status: 400 });

  try {
    const updated = await updateCatalogModelById(id, patch);
    if (!updated) return NextResponse.json({ error: "Model not found" }, { status: 404 });
    await auditLog({
      source: "admin",
      action: "update",
      message: `AI model catalogue updated by ${user.name}`,
      meta: {
        id,
        providerId: updated.providerId,
        modelId: updated.modelId,
        fields: Object.keys(patch),
        fieldsPatch: patch,
      },
    });
    return NextResponse.json({
      model: {
        id: updated.id,
        providerKey: updated.providerId,
        modelId: updated.modelId,
        displayName: updated.displayName,
        isAvailable: updated.isAvailable,
        isEnabled: updated.isEnabled,
        isDefaultFast: updated.isDefaultFast,
        isDefaultStrong: updated.isDefaultStrong,
        assignedRoles: updated.assignedRoles.length ? updated.assignedRoles.join(",") : null,
      },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not update model" }, { status: 400 });
  }
}
