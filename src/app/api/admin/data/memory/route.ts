import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { forgetAdminMemory, getAdminMemory, listAdminMemory, updateAdminMemory } from "@/features/memory";

export const dynamic = "force-dynamic";

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;
  const params = req.nextUrl.searchParams;
  const memories = await listAdminMemory({
    scopeType: (text(params.get("scopeType")) || undefined) as any,
    namespace: text(params.get("namespace")) || undefined,
    status: text(params.get("status")) || undefined,
    limit: Number(params.get("limit") ?? 100),
  });
  return NextResponse.json({ memories });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const result = await getAdminMemory(text((body as any).id), user.id, text((body as any).reason));
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}

export async function PATCH(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const result = await updateAdminMemory(text((body as any).id), user.id, text((body as any).reason), (body as any).value);
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}

export async function DELETE(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const result = await forgetAdminMemory(text((body as any).id), user.id, text((body as any).reason));
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
