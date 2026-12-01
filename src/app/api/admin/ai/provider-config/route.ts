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
        aiProvider: global.aiProvider ?? "builtin-zai",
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
    const patch = body.patch ?? {};
    const updates: { field: string; masked?: string }[] = [];

    const { file } = await loadProviderConfigFile();
    const { entry } = getEntry(file, providerId);
    const preset = getAiProvider(providerId);

    if (patch.baseUrl !== undefined) {
      const v = String(patch.baseUrl).trim();
      if (v !== "" && (!/^https:\/\/\S+$/i.test(v) || v.length > 500)) {
        return NextResponse.json({ error: "Base URL must be empty or a https URL (max 500 characters)" }, { status: 400 });
      }
      if (entry.baseUrl !== v) {
        entry.baseUrl = v;
        updates.push({ field: "baseUrl" });
      }
    }
    if (patch.apiKey !== undefined) {
      const v = String(patch.apiKey).trim();
      if (v.length > 500) {
        return NextResponse.json({ error: "API key must be at most 500 characters" }, { status: 400 });
      }
      if (entry.apiKey !== v) {
        entry.apiKey = v;
        updates.push({ field: "apiKey", masked: v ? `${v.slice(0, 4)}…${v.slice(-4)}` : "(removed)" });
        // A new key is unverified until the next fetch/test
        setConnection(entry, "not_connected", v ? "API key updated — fetch models to verify." : "API key removed.");
      }
    }
    if (patch.selectedModel !== undefined) {
      const v = String(patch.selectedModel).trim();
      if (v.length > 200) {
        return NextResponse.json({ error: "Model id must be at most 200 characters" }, { status: 400 });
      }
      if (entry.selectedModel !== v) {
        entry.selectedModel = v;
        updates.push({ field: "selectedModel" });
      }
    }

    await persistProviderConfigFile(file);
    if (updates.length > 0 && preset) {
      await db.systemLog.create({
        data: {
          level: "AUDIT", source: "admin", action: "ai_provider_config",
          message: `AI provider config updated for ${preset.vendor}: ${updates.map((u) => u.field).join(", ")} by ${user.name}`,
          meta: JSON.stringify({
            providerId,
            fields: updates.map((u) => u.field),
            // never store key material in the audit log
            apiKeyMask: updates.find((u) => u.field === "apiKey")?.masked ?? null,
          }),
        },
      });
    }
    return NextResponse.json({ ok: true, providerId, provider: sanitizeEntry(entry) });
  } catch (e) {
    console.error("PUT /api/admin/ai/provider-config", e);
    return NextResponse.json({ error: "Failed to save provider configuration" }, { status: 500 });
  }
}
