/**
 * [INPUT]: depends on admin session, provider config store, custom provider service and audit log
 * [OUTPUT]: exports POST /api/admin/ai/provider-config/remove-key for static and custom providers
 * [POS]: admin API boundary; removes encrypted credentials and resets connection status
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { auditLog } from "@/lib/core/audit";
import { requireAdminFresh } from "@/lib/auth/server/session";
import {
  getEntry,
  loadProviderConfigFile,
  persistProviderConfigFile,
  sanitizeEntry,
  setConnection,
} from "@/lib/ai/provider-config";
import { isAiProviderId, isCustomProviderId } from "@/lib/ai/providers";
import { getCustomProviderRecordByProviderId } from "@/lib/ai/providers/custom";
import { updateCustomProvider } from "@/lib/services/custom-providers";

export const dynamic = "force-dynamic";

// POST /api/admin/ai/provider-config/remove-key — { providerId }
// Clears one provider's stored API key. Its model cache and selected model are
// kept (they belong to the account, not the key) but the connection status
// resets to not_connected until a new key is verified.
export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const body = (await req.json()) as { providerId?: unknown };
    const providerId = typeof body.providerId === "string" ? body.providerId : "";
    if (!isAiProviderId(providerId)) {
      return NextResponse.json({ error: "Unknown providerId" }, { status: 400 });
    }
    if (isCustomProviderId(providerId)) {
      const record = await getCustomProviderRecordByProviderId(providerId);
      if (!record) return NextResponse.json({ error: "Custom provider not found" }, { status: 404 });
      const view = await updateCustomProvider(record.id, { removeApiKey: true }, { id: user.id, name: user.name });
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
    entry.apiKey = "";
    setConnection(entry, "not_connected", "API key removed — connection not verified.");
    await persistProviderConfigFile(file);
    await auditLog({ source: "admin", action: "ai_provider_config", message: `API key removed for ${providerId} by ${user.name}`, meta: { providerId, field: "apiKey", apiKeyMask: "(removed)" } });
    return NextResponse.json({ ok: true, providerId, provider: sanitizeEntry(entry) });
  } catch (e) {
    console.error("POST /api/admin/ai/provider-config/remove-key", e);
    return NextResponse.json({ error: "Failed to remove the API key" }, { status: 500 });
  }
}
