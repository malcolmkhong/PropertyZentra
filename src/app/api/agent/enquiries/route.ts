import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import { requireVerifiedAgent } from "@/lib/auth/server/session";

export const dynamic = "force-dynamic";

/**
 * GET /api/agent/enquiries — the agent's inbox. Ownership boundary:
 * only enquiries directed to this agent (via their listings or the
 * directory contact flow).
 *
 * Query: ?status=NEW|IN_PROGRESS|RESOLVED
 */
export async function GET(req: NextRequest) {
  const { user, error } = await requireVerifiedAgent();
  if (error) return error;

  try {
    const status = req.nextUrl.searchParams.get("status");
    const where: Prisma.InquiryWhereInput = { agentId: user.id };
    if (status && ["NEW", "IN_PROGRESS", "RESOLVED"].includes(status)) {
      where.status = status;
    }

    const enquiries = await db.inquiry.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        type: true,
        name: true,
        email: true,
        phone: true,
        message: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        userId: true,
        property: { select: { id: true, slug: true, title: true } },
        messages: {
          orderBy: { createdAt: "asc" },
          select: { id: true, authorRole: true, authorName: true, body: true, createdAt: true },
        },
        _count: { select: { messages: true } },
      },
    });

    const counts = {
      NEW: await db.inquiry.count({ where: { agentId: user.id, status: "NEW" } }),
      IN_PROGRESS: await db.inquiry.count({ where: { agentId: user.id, status: "IN_PROGRESS" } }),
      RESOLVED: await db.inquiry.count({ where: { agentId: user.id, status: "RESOLVED" } }),
    };

    return NextResponse.json({ enquiries, counts });
  } catch (err) {
    console.error("GET /api/agent/enquiries failed:", err);
    return NextResponse.json({ error: "Failed to load your enquiries." }, { status: 500 });
  }
}
