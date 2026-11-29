import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";
import { readAiConfig, syncAiModels } from "@/lib/ai/runtime";
import { parseAiModelsCache, cacheForProvider } from "@/lib/ai-providers";

export const dynamic = "force-dynamic";

// GET /api/admin/ai/models — current discovery mode + cached/known model list
export async function GET() {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const cfg = await readAiConfig();
    const raw = await db.setting.findUnique({ where: { key: "aiModelsCache" } });
    const cache = cacheForProvider(parseAiModelsCache(raw?.value), cfg.preset.id);
    return NextResponse.json({
      providerId: cfg.preset.id,
      providerLabel: cfg.preset.vendor,
      discovery: cfg.preset.discovery,
      ready: cfg.ready,
      missing: cfg.missing,
      cache,
      known: cfg.preset.knownModels,
      selectedModel: cfg.model,
    });
  } catch (e) {
    console.error("GET /api/admin/ai/models", e);
    return NextResponse.json({ error: "Failed to load model configuration" }, { status: 500 });
  }
}

// POST /api/admin/ai/models — discover & synchronise the model list
export async function POST() {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const result = await syncAiModels();
    if (!result.ok) {
      // Config problems → 400; upstream provider failures → 502
      const isConfigError = result.error.startsWith("Complete the provider configuration") || result.error.includes("does not expose");
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: isConfigError ? 400 : 502 },
      );
    }
    await db.systemLog.create({
      data: {
        level: "AUDIT", source: "admin", action: "ai_models_sync",
        message: `AI models synced (${result.source}): ${result.count} models by ${user.name}`,
      },
    });
    return NextResponse.json({ ok: true, count: result.count, syncedAt: result.syncedAt, source: result.source, models: result.models });
  } catch (e) {
    console.error("POST /api/admin/ai/models", e);
    return NextResponse.json({ ok: false, error: "Model synchronisation failed unexpectedly" }, { status: 500 });
  }
}
