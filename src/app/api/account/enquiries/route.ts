import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireActiveUser } from "@/lib/auth/server/session";

export const dynamic = "force-dynamic";

/**
 * GET /api/account/enquiries — the user's own enquiries + thread messages.
 * Ownership boundary: userId = session user (or email match on guest posts).
 */
export async function GET(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const status = req.nextUrl.searchParams.get("status");
    const where: { userId: string; status?: string } = { userId: user.id };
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
        message: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        property: { select: { id: true, slug: true, title: true } },
        agent: { select: { id: true, name: true, agency: true } },
        messages: {
          orderBy: { createdAt: "asc" },
          select: { id: true, authorRole: true, authorName: true, body: true, createdAt: true },
        },
      },
    });

    return NextResponse.json({ enquiries });
  } catch (err) {
    console.error("GET /api/account/enquiries failed:", err);
    return NextResponse.json({ error: "Failed to load your enquiries." }, { status: 500 });
  }
}
