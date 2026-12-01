import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";
import { syncAiModels } from "@/lib/ai/runtime";
import { resolveProviderRuntime, sanitizeEntry } from "@/lib/ai/provider-config";

export const dynamic = "force-dynamic";

// GET /api/admin/ai/models — discovery mode + cached model list for one provider
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const providerId = req.nextUrl.searchParams.get("providerId") ?? undefined;
    const rt = await resolveProviderRuntime(providerId);
    return NextResponse.json({
      providerId: rt.preset.id,
      providerLabel: rt.preset.vendor,
      discovery: rt.preset.discovery,
      ready: rt.apiKey !== "" || rt.preset.requiresApiKey === false,
      cache: rt.entry.modelsCache,
      selectedModel: rt.selectedModel,
      connection: rt.entry.connection,
    });
  } catch (e) {
    console.error("GET /api/admin/ai/models", e);
    return NextResponse.json({ error: "Failed to load model configuration" }, { status: 500 });
  }
}

// POST /api/admin/ai/models — { providerId? } fetch the model list directly
// from that provider's API (pagination handled server-side), cache it per
// provider and record the connection outcome. Errors carry a machine-readable
// `kind` (auth | permission | rate_limit | network | server | request | config | empty)
// so the UI can explain exactly what went wrong.
export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const body = (await req.json().catch(() => ({}))) as { providerId?: unknown };
    const providerId = typeof body.providerId === "string" && body.providerId ? body.providerId : undefined;
    const result = await syncAiModels(providerId);
    if (!result.ok) {
      const status =
        result.kind === "config"
          ? 400
          : result.kind === "auth" || result.kind === "permission"
            ? 401
            : result.kind === "rate_limit"
              ? 429
              : result.kind === "network"
                ? 504
                : 502;
      return NextResponse.json({ ok: false, kind: result.kind, error: result.error }, { status });
    }
    await db.systemLog.create({
      data: {
        level: "AUDIT", source: "admin", action: "ai_models_sync",
        message: `AI models fetched from provider API (${result.pages} page(s)): ${result.count} models by ${user.name}`,
      },
    });
    // Return the refreshed per-provider state so the UI can update atomically
    const rt = await resolveProviderRuntime(providerId);
    return NextResponse.json({
      ok: true,
      count: result.count,
      pages: result.pages,
      syncedAt: result.syncedAt,
      source: result.source,
      models: result.models,
      providerId: rt.preset.id,
      provider: sanitizeEntry(rt.entry),
    });
  } catch (e) {
    console.error("POST /api/admin/ai/models", e);
    return NextResponse.json({ ok: false, kind: "server", error: "Model synchronisation failed unexpectedly" }, { status: 500 });
  }
}
