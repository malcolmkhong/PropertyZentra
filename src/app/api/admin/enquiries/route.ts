import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/enquiries — platform-wide enquiry & complaint oversight.
 * Query: ?q=<search>&type=GENERAL|VIEWING|REPORT|AGENT_CONTACT&status=NEW|IN_PROGRESS|RESOLVED&unassigned=1
 */
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;

  try {
    const sp = req.nextUrl.searchParams;
    const q = (sp.get("q") || "").trim();
    const type = sp.get("type");
    const status = sp.get("status");
    const unassigned = sp.get("unassigned") === "1";

    const where: Prisma.InquiryWhereInput = {};
    if (type && ["GENERAL", "VIEWING", "REPORT", "AGENT_CONTACT"].includes(type)) where.type = type;
    if (status && ["NEW", "IN_PROGRESS", "RESOLVED"].includes(status)) where.status = status;
    if (unassigned) where.agentId = null;
    if (q) {
      where.OR = [{ name: { contains: q } }, { email: { contains: q } }, { message: { contains: q } }];
    }

    const enquiries = await db.inquiry.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      take: 100,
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
        agentId: true,
        agent: { select: { id: true, name: true, agency: true } },
        property: { select: { id: true, slug: true, title: true } },
        messages: {
          orderBy: { createdAt: "asc" },
          select: { id: true, authorRole: true, authorName: true, body: true, createdAt: true },
        },
      },
    });

    const counts = {
      NEW: await db.inquiry.count({ where: { status: "NEW" } }),
      IN_PROGRESS: await db.inquiry.count({ where: { status: "IN_PROGRESS" } }),
      RESOLVED: await db.inquiry.count({ where: { status: "RESOLVED" } }),
      REPORT: await db.inquiry.count({ where: { type: "REPORT", status: { not: "RESOLVED" } } }),
    };

    return NextResponse.json({ enquiries, counts });
  } catch (err) {
    console.error("GET /api/admin/enquiries failed:", err);
    return NextResponse.json({ error: "Failed to load enquiries." }, { status: 500 });
  }
}
