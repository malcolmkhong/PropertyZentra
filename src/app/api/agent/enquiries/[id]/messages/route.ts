import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAgent } from "@/lib/session";
import { notifyUser } from "@/lib/notify";
import { auditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/agent/enquiries/[id]/messages — agent reply on own enquiry thread.
 * body: { body }
 * Replies to registered customers also create an in-portal notification.
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireAgent();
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
      select: { id: true, agentId: true, userId: true, name: true, propertyId: true, status: true },
    });
    if (!inquiry) return NextResponse.json({ error: "Enquiry not found." }, { status: 404 });
    if (inquiry.agentId !== user.id) {
      return NextResponse.json({ error: "You can only reply to enquiries directed to you." }, { status: 403 });
    }

    const message = await db.inquiryMessage.create({
      data: {
        inquiryId: id,
        authorId: user.id,
        authorRole: "AGENT",
        authorName: user.name,
        body: text,
      },
      select: { id: true, createdAt: true },
    });

    // lead pipeline: a reply marks the enquiry as in progress
    await db.inquiry.update({ where: { id }, data: { status: inquiry.status === "NEW" ? "IN_PROGRESS" : inquiry.status } });

    if (inquiry.userId) {
      await notifyUser(inquiry.userId, {
        type: "ENQUIRY",
        title: "Reply to your enquiry",
        body: `${user.name} replied: ${text.slice(0, 90)}${text.length > 90 ? "…" : ""}`,
        link: "/account/enquiries",
      });
    }

    await auditLog({
      source: "agent",
      action: "enquiry_reply",
      message: `Agent replied on enquiry ${id}`,
      meta: { agentId: user.id, inquiryId: id },
    });

    return NextResponse.json({ id: message.id, createdAt: message.createdAt }, { status: 201 });
  } catch (err) {
    console.error("POST /api/agent/enquiries/[id]/messages failed:", err);
    return NextResponse.json({ error: "Failed to send your reply." }, { status: 500 });
  }
}
