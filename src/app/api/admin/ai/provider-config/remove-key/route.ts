import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";
import {
  getEntry,
  loadProviderConfigFile,
  persistProviderConfigFile,
  sanitizeEntry,
  setConnection,
} from "@/lib/ai/provider-config";
import { AI_PROVIDER_IDS, getAiProvider } from "@/lib/ai-providers";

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
    if (!(AI_PROVIDER_IDS as readonly string[]).includes(providerId)) {
      return NextResponse.json({ error: "Unknown providerId" }, { status: 400 });
    }
    const preset = getAiProvider(providerId);
    const { file } = await loadProviderConfigFile();
    const { entry } = getEntry(file, providerId);
    entry.apiKey = "";
    setConnection(entry, "not_connected", "API key removed — connection not verified.");
    await persistProviderConfigFile(file);
    await db.systemLog.create({
      data: {
        level: "AUDIT", source: "admin", action: "ai_provider_config",
        message: `API key removed for ${preset?.vendor ?? providerId} by ${user.name}`,
        meta: JSON.stringify({ providerId, field: "apiKey", apiKeyMask: "(removed)" }),
      },
    });
    return NextResponse.json({ ok: true, providerId, provider: sanitizeEntry(entry) });
  } catch (e) {
    console.error("POST /api/admin/ai/provider-config/remove-key", e);
    return NextResponse.json({ error: "Failed to remove the API key" }, { status: 500 });
  }
}
