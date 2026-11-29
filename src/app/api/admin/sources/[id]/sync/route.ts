import { NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/session";
import { runOneSourceCheck } from "@/lib/automation/engine";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await params;
  const name = decodeURIComponent(id);
  try {
    const result = await runOneSourceCheck(name);
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Source check failed" },
      { status: 404 }
    );
  }
}
