import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireActiveUser } from "@/lib/session";
import { notifyUser } from "@/lib/notify";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/account/enquiries/[id]/messages — user reply on own enquiry thread.
 * Notifies the responsible agent.
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const payload = (await req.json().catch(() => null)) as { body?: string } | null;
    const text = (payload?.body || "").trim();
    if (text.length < 2 || text.length > 4000) {
      return NextResponse.json({ error: "Message must be 2-4000 characters." }, { status: 400 });
    }

    const inquiry = await db.inquiry.findUnique({
      where: { id },
      select: { id: true, userId: true, agentId: true, status: true },
    });
    if (!inquiry) return NextResponse.json({ error: "Enquiry not found." }, { status: 404 });
    if (inquiry.userId !== user.id) {
      return NextResponse.json({ error: "You can only reply to your own enquiries." }, { status: 403 });
    }

    const message = await db.inquiryMessage.create({
      data: {
        inquiryId: id,
        authorId: user.id,
        authorRole: user.role === "ADMIN" ? "ADMIN" : "USER",
        authorName: user.name,
        body: text,
      },
      select: { id: true, createdAt: true },
    });

    await db.inquiry.update({
      where: { id },
      data: { status: inquiry.status === "RESOLVED" ? "IN_PROGRESS" : inquiry.status },
    });

    if (inquiry.agentId) {
      await notifyUser(inquiry.agentId, {
        type: "ENQUIRY",
        title: "Customer reply on an enquiry",
        body: `${user.name}: ${text.slice(0, 90)}${text.length > 90 ? "…" : ""}`,
        link: "/agent/enquiries",
      });
    }

    return NextResponse.json({ id: message.id, createdAt: message.createdAt }, { status: 201 });
  } catch (err) {
    console.error("POST /api/account/enquiries/[id]/messages failed:", err);
    return NextResponse.json({ error: "Failed to send your message." }, { status: 500 });
  }
}
