import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { EnquiryError, staffReply, updateEnquiry } from "@/lib/services/enquiries";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

function enquiryError(err: unknown, label: string, fallback: string) {
  const refused = serviceErrorBody(err);
  if (refused) return NextResponse.json(refused.body, { status: refused.status });
  console.error(`${label} failed:`, err);
  return NextResponse.json({ error: fallback }, { status: 500 });
}

/**
 * PATCH /api/admin/enquiries/[id] — status transition on any enquiry (flow in services/enquiries).
 * body: { status }
 */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { user: admin, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const body = (await req.json().catch(() => null)) as { status?: string } | null;
    const { status } = await updateEnquiry(id, { status: body?.status || "" }, { id: admin.id, name: admin.name, role: "ADMIN" });
    return NextResponse.json({ ok: true, status });
  } catch (err) {
    return enquiryError(err, "PATCH /api/admin/enquiries/[id]", "Failed to update the enquiry.");
  }
}

/**
 * POST /api/admin/enquiries/[id] — admin reply on any enquiry thread.
 * body: { body }
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  const { user: admin, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const payload = (await req.json().catch(() => null)) as { body?: string } | null;
    const message = await staffReply(id, payload?.body, { id: admin.id, name: admin.name, role: "ADMIN" });
    return NextResponse.json({ id: message.id, createdAt: message.createdAt }, { status: 201 });
  } catch (err) {
    return enquiryError(err, "POST /api/admin/enquiries/[id]", "Failed to send the reply.");
  }
}
