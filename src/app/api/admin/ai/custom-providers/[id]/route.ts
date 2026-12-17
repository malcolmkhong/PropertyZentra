/**
 * [INPUT]: depends on admin session and custom provider service
 * [OUTPUT]: GET/PATCH/DELETE /api/admin/ai/custom-providers/[id] — read, update and delete one custom provider
 * [POS]: admin API boundary for a single dynamic custom provider
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { getCustomProviderView, updateCustomProvider, deleteCustomProvider } from "@/lib/services/custom-providers";
import { errorMessage } from "@/lib/core/api-client";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const { id } = await params;
    const provider = await getCustomProviderView(id);
    if (!provider) return NextResponse.json({ error: "Custom provider not found" }, { status: 404 });
    return NextResponse.json({ provider });
  } catch (e) {
    console.error("GET /api/admin/ai/custom-providers/[id]", e);
    return NextResponse.json({ error: "Failed to load custom provider" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const { id } = await params;
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const provider = await updateCustomProvider(id, body, { id: user.id, name: user.name });
    return NextResponse.json({ ok: true, provider });
  } catch (e) {
    const message = errorMessage(e, "Failed to update custom provider");
    console.error("PATCH /api/admin/ai/custom-providers/[id]", e);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const { id } = await params;
    await deleteCustomProvider(id, { id: user.id, name: user.name });
    return NextResponse.json({ ok: true });
  } catch (e) {
    const message = errorMessage(e, "Failed to delete custom provider");
    console.error("DELETE /api/admin/ai/custom-providers/[id]", e);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
