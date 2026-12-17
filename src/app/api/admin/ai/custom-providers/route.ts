/**
 * [INPUT]: depends on admin session, custom provider service and provider model sync service
 * [OUTPUT]: GET/POST /api/admin/ai/custom-providers — list and create dynamic custom AI providers
 * [POS]: admin API boundary for custom providers; persists encrypted credentials and base URL/model config
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { listCustomProviders, createCustomProvider } from "@/lib/services/custom-providers";
import { errorMessage } from "@/lib/core/api-client";

export const dynamic = "force-dynamic";

export async function GET() {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    return NextResponse.json({ providers: await listCustomProviders() });
  } catch (e) {
    console.error("GET /api/admin/ai/custom-providers", e);
    return NextResponse.json({ error: "Failed to load custom providers" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const provider = await createCustomProvider(body, { id: user.id, name: user.name });
    return NextResponse.json({ ok: true, provider });
  } catch (e) {
    const message = errorMessage(e, "Failed to create custom provider");
    console.error("POST /api/admin/ai/custom-providers", e);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
