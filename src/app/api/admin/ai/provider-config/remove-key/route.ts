/**
 * [INPUT]: depends on admin session, provider mutation service
 * [OUTPUT]: exports POST /api/admin/ai/provider-config/remove-key for static and custom providers
 * [POS]: admin API boundary; delegates credential removal to services/ai-provider-config
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { isAiProviderId } from "@/lib/ai/providers";
import { removeProviderKey } from "@/lib/services/ai-provider-config";
import { serviceErrorBody } from "@/lib/services/service-utils";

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
    try {
      const mutation = await removeProviderKey(providerId, { id: user.id, name: user.name });
      return NextResponse.json({ ok: true, providerId, provider: mutation.provider });
    } catch (e) {
      const serviceError = serviceErrorBody(e);
      if (serviceError) return NextResponse.json(serviceError.body, { status: serviceError.status });
      throw e;
    }
  } catch (e) {
    console.error("POST /api/admin/ai/provider-config/remove-key", e);
    return NextResponse.json({ error: "Failed to remove the API key" }, { status: 500 });
  }
}
