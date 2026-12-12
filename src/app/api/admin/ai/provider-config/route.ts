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
import { AI_PROVIDER_IDS, getAiProvider } from "@/lib/ai/providers";
import { errorMessage } from "@/lib/core/api-client";

export const dynamic = "force-dynamic";

// GET /api/admin/ai/provider-config — every provider's own config (keys masked),
// plus the global AI keys. Raw API keys never leave the server.
export async function GET() {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const [{ file }, globals] = await Promise.all([
      loadProviderConfigFile(),
      db.setting.findMany({
        where: { key: { in: ["aiProvider", "aiNetworkAccess", "aiCustomFlavor"] } },
        select: { key: true, value: true },
      }),
    ]);
    const providers: Record<string, ReturnType<typeof sanitizeEntry>> = {};
    for (const [id, entry] of Object.entries(file.providers)) providers[id] = sanitizeEntry(entry);
    const global = Object.fromEntries(globals.map((r) => [r.key, r.value]));
    return NextResponse.json({
      providers,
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
    if (!(AI_PROVIDER_IDS as readonly string[]).includes(providerId)) {
      return NextResponse.json({ error: "Unknown providerId" }, { status: 400 });
    }
    const { file } = await loadProviderConfigFile();
    const { entry } = getEntry(file, providerId);
    const preset = getAiProvider(providerId);

    let updates: ProviderPatchUpdate[];
    try {
      updates = applyProviderPatch(entry, body.patch ?? {});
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
