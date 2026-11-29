import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";
import { notifyUser } from "@/lib/notify";
import { auditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const FLOW: Record<string, string[]> = {
  NEW: ["IN_PROGRESS", "RESOLVED"],
  IN_PROGRESS: ["RESOLVED", "NEW"],
  RESOLVED: ["IN_PROGRESS"],
};

/**
 * PATCH /api/admin/enquiries/[id] — status transition on any enquiry.
 * body: { status }
 */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { user: admin, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const body = (await req.json().catch(() => null)) as { status?: string } | null;
    const status = body?.status || "";

    const inquiry = await db.inquiry.findUnique({
      where: { id },
      select: { id: true, status: true, userId: true, agentId: true },
    });
    if (!inquiry) return NextResponse.json({ error: "Enquiry not found." }, { status: 404 });
    if (!FLOW[inquiry.status]?.includes(status)) {
      return NextResponse.json({ error: `Cannot change status from ${inquiry.status} to ${status}.` }, { status: 400 });
    }

    await db.inquiry.update({ where: { id }, data: { status } });

    if (inquiry.userId) {
      await notifyUser(inquiry.userId, {
        type: "ENQUIRY",
        title: `Enquiry ${status === "RESOLVED" ? "resolved" : "updated"}`,
        body: "The status of your enquiry was updated by the platform team.",
        link: "/account/enquiries",
      });
    }

    await auditLog({
      source: "admin",
      action: "enquiry_status",
      message: `Enquiry ${id} moved to ${status}`,
      meta: { adminId: admin.id, inquiryId: id, status },
    });

    return NextResponse.json({ ok: true, status });
  } catch (err) {
    console.error("PATCH /api/admin/enquiries/[id] failed:", err);
    return NextResponse.json({ error: "Failed to update the enquiry." }, { status: 500 });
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
    const text = (payload?.body || "").trim();
    if (text.length < 2 || text.length > 4000) {
      return NextResponse.json({ error: "Reply must be 2-4000 characters." }, { status: 400 });
    }

    const inquiry = await db.inquiry.findUnique({
      where: { id },
      select: { id: true, userId: true, agentId: true, status: true },
    });
    if (!inquiry) return NextResponse.json({ error: "Enquiry not found." }, { status: 404 });

    const message = await db.inquiryMessage.create({
      data: {
        inquiryId: id,
        authorId: admin.id,
        authorRole: "ADMIN",
        authorName: admin.name,
        body: text,
      },
      select: { id: true, createdAt: true },
    });

    if (inquiry.userId) {
      await notifyUser(inquiry.userId, {
        type: "ENQUIRY",
        title: "Reply from the RumahIQ team",
        body: text.slice(0, 90) + (text.length > 90 ? "…" : ""),
        link: "/account/enquiries",
      });
    }
    if (inquiry.agentId) {
      await notifyUser(inquiry.agentId, {
        type: "ENQUIRY",
        title: "Platform note on an enquiry",
        body: text.slice(0, 90) + (text.length > 90 ? "…" : ""),
        link: "/agent/enquiries",
      });
    }

    await auditLog({ source: "admin", action: "enquiry_reply", message: `Admin replied on enquiry ${id}`, meta: { adminId: admin.id, inquiryId: id } });

    return NextResponse.json({ id: message.id, createdAt: message.createdAt }, { status: 201 });
  } catch (err) {
    console.error("POST /api/admin/enquiries/[id] failed:", err);
    return NextResponse.json({ error: "Failed to send the reply." }, { status: 500 });
  }
}
