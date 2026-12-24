/**
 * [INPUT]: depends on admin session, provider config read store, provider mutation service, custom provider service and audit log
 * [OUTPUT]: exports GET/PUT /api/admin/ai/provider-config for static and custom provider configuration
 * [POS]: admin API boundary; reads masked provider views and delegates writes to services/ai-provider-config
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";
import {
  loadProviderConfigFile,
  sanitizeEntry,
} from "@/lib/ai/provider-config";
import { isAiProviderId, getAiProvider } from "@/lib/ai/providers";
import { getSelectedProviderId } from "@/lib/ai/platform-selection";
import { getProviderCatalogState } from "@/lib/ai/model-catalog";
import { listCustomProviders } from "@/lib/services/custom-providers";
import { updateProviderConfiguration } from "@/lib/services/ai-provider-config";
import { serviceErrorBody } from "@/lib/services/service-utils";

export const dynamic = "force-dynamic";

// GET /api/admin/ai/provider-config — every provider's own config (keys masked),
// plus the global AI keys. Raw API keys never leave the server.
export async function GET() {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const [{ file }, globals, customProviders, selectedProviderId] = await Promise.all([
      loadProviderConfigFile(),
      db.setting.findMany({
        where: { key: { in: ["aiNetworkAccess", "aiCustomFlavor"] } },
        select: { key: true, value: true },
      }),
      listCustomProviders(),
      getSelectedProviderId(),
    ]);
    const providers: Record<string, ReturnType<typeof sanitizeEntry>> = {};
    for (const [id, entry] of Object.entries(file.providers)) {
      const preset = getAiProvider(id);
      const sanitized = sanitizeEntry(entry);
      if (preset) {
        const catalog = await getProviderCatalogState(id, preset);
        if (catalog.hasRows) {
          sanitized.modelsCache = { syncedAt: catalog.syncedAt, source: catalog.source, models: catalog.models };
        }
      }
      providers[id] = sanitized;
    }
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
        aiProvider: selectedProviderId,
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
    try {
      const mutation = await updateProviderConfiguration(providerId, patch, { id: user.id, name: user.name });
      return NextResponse.json({ ok: true, providerId, provider: mutation.provider });
    } catch (e) {
      const serviceError = serviceErrorBody(e);
      if (serviceError) return NextResponse.json(serviceError.body, { status: serviceError.status });
      console.error("PUT /api/admin/ai/provider-config", e);
      return NextResponse.json({ error: "Failed to save provider configuration" }, { status: 500 });
    }
  } catch (e) {
    console.error("PUT /api/admin/ai/provider-config", e);
    return NextResponse.json({ error: "Failed to save provider configuration" }, { status: 500 });
  }
}
