import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/users — platform user directory (USER role accounts plus
 * optional search). Agents and admins are managed via their own endpoints.
 *
 * Query: ?q=<search>&status=ACTIVE|SUSPENDED
 */
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;

  try {
    const q = (req.nextUrl.searchParams.get("q") || "").trim();
    const status = req.nextUrl.searchParams.get("status");

    const where: Prisma.UserWhereInput = { role: "USER" };
    if (status && ["ACTIVE", "SUSPENDED"].includes(status)) where.status = status;
    if (q) {
      where.OR = [
        { name: { contains: q } },
        { email: { contains: q } },
      ];
    }

    const users = await db.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        agentStatus: true,
        createdAt: true,
        _count: { select: { savedProperties: true, inquiries: true, appointmentsAsGuest: true } },
      },
    });

    return NextResponse.json({ users });
  } catch (err) {
    console.error("GET /api/admin/users failed:", err);
    return NextResponse.json({ error: "Failed to load users." }, { status: 500 });
  }
}
