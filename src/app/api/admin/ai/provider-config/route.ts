/**
 * [INPUT]: depends on admin session, provider config store, custom provider service and audit log
 * [OUTPUT]: exports GET/PUT /api/admin/ai/provider-config for static and custom provider configuration
 * [POS]: admin API boundary; returns masked provider views and delegates custom provider mutations to the custom service
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { requireAdminFresh } from "@/lib/auth/server/session";
import {
  applyProviderPatch,
  getEntry,
  loadProviderConfigFile,
  persistProviderConfigFile,
  sanitizeEntry,
  type ProviderPatchUpdate,
} from "@/lib/ai/provider-config";
import { customProviderId, getAiProvider, isAiProviderId, isCustomProviderId } from "@/lib/ai/providers";
import { getCustomProviderRecordByProviderId } from "@/lib/ai/providers/custom";
import { listCustomProviders, updateCustomProvider } from "@/lib/services/custom-providers";
import { errorMessage } from "@/lib/core/api-client";

export const dynamic = "force-dynamic";

// GET /api/admin/ai/provider-config — every provider's own config (keys masked),
// plus the global AI keys. Raw API keys never leave the server.
export async function GET() {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const [{ file }, globals, customProviders] = await Promise.all([
      loadProviderConfigFile(),
      db.setting.findMany({
        where: { key: { in: ["aiProvider", "aiNetworkAccess", "aiCustomFlavor"] } },
        select: { key: true, value: true },
      }),
      listCustomProviders(),
    ]);
    const providers: Record<string, ReturnType<typeof sanitizeEntry>> = {};
    for (const [id, entry] of Object.entries(file.providers)) providers[id] = sanitizeEntry(entry);
    for (const custom of customProviders) {
      providers[custom.providerId] = {
        hasApiKey: custom.hasApiKey,
        apiKeyMasked: custom.apiKeyMasked,
        baseUrl: custom.baseUrl,
        selectedModel: custom.selectedModel,
        modelsCache: custom.modelsCache,
        connection: custom.connection,
      };
    }
    const global = Object.fromEntries(globals.map((r) => [r.key, r.value]));
    return NextResponse.json({
      providers,
      customProviders,
      global: {
        // empty / unsupported → the settings UI shows "Choose an AI provider"
        aiProvider: global.aiProvider ?? "",
        aiNetworkAccess: global.aiNetworkAccess ?? "false",
        aiCustomFlavor: global.aiCustomFlavor ?? "openai",
      },
    });
  } catch (e) {
    console.error("GET /api/admin/ai/provider-config", e);
    return NextResponse.json({ error: "Failed to load provider configuration" }, { status: 500 });
  }
}

// PUT /api/admin/ai/provider-config — { providerId, patch: { baseUrl?, apiKey?, selectedModel? } }
// Auto-save target for the AI provider section. Responds with the sanitized
// entry (masked key) — the raw key is only ever written, never read back.
export async function PUT(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const body = (await req.json()) as {
      providerId?: unknown;
      patch?: { baseUrl?: unknown; apiKey?: unknown; selectedModel?: unknown };
    };
    const providerId = typeof body.providerId === "string" ? body.providerId : "";
    if (!isAiProviderId(providerId)) {
      return NextResponse.json({ error: "Unknown providerId" }, { status: 400 });
    }
    const patch = body.patch ?? {};
    if (isCustomProviderId(providerId)) {
      const record = await getCustomProviderRecordByProviderId(providerId);
      if (!record) return NextResponse.json({ error: "Custom provider not found" }, { status: 404 });
      let view;
      try {
        view = await updateCustomProvider(record.id, {
          ...(patch.baseUrl !== undefined ? { baseUrl: patch.baseUrl } : {}),
          ...(patch.apiKey !== undefined ? { apiKey: patch.apiKey } : {}),
          ...(patch.selectedModel !== undefined ? { selectedModel: patch.selectedModel } : {}),
        }, { id: user.id, name: user.name });
      } catch (e) {
        return NextResponse.json({ error: errorMessage(e, "Invalid patch") }, { status: 400 });
      }
      return NextResponse.json({ ok: true, providerId, provider: {
        hasApiKey: view.hasApiKey,
        apiKeyMasked: view.apiKeyMasked,
        baseUrl: view.baseUrl,
        selectedModel: view.selectedModel,
        modelsCache: view.modelsCache,
        connection: view.connection,
      } });
    }
    const { file } = await loadProviderConfigFile();
    const { entry } = getEntry(file, providerId);
    const preset = getAiProvider(providerId);

    let updates: ProviderPatchUpdate[];
    try {
      updates = applyProviderPatch(entry, patch);
    } catch (e) {
      return NextResponse.json({ error: errorMessage(e, "Invalid patch") }, { status: 400 });
    }

    await persistProviderConfigFile(file);
    if (updates.length > 0 && preset) {
      await auditLog({ source: "admin", action: "ai_provider_config", message: `AI provider config updated for ${preset.vendor}: ${updates.map((u) => u.field).join(", ")} by ${user.name}`, meta: {
        providerId,
        fields: updates.map((u) => u.field),
        // never store key material in the audit log
        apiKeyMask: updates.find((u) => u.field === "apiKey")?.masked ?? null,
      } });
    }
    return NextResponse.json({ ok: true, providerId, provider: sanitizeEntry(entry) });
  } catch (e) {
    console.error("PUT /api/admin/ai/provider-config", e);
    return NextResponse.json({ error: "Failed to save provider configuration" }, { status: 500 });
  }
}
