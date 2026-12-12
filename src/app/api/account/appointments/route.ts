import { NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireActiveUser } from "@/lib/auth/server/session";

export const dynamic = "force-dynamic";

/**
 * GET /api/account/appointments — the user's own viewing requests.
 */
export async function GET() {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const appointments = await db.appointment.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        preferredAt: true,
        note: true,
        status: true,
        responseNote: true,
        createdAt: true,
        property: { select: { id: true, slug: true, title: true, images: true, address: true } },
        agent: { select: { id: true, name: true, agency: true } },
      },
    });

    return NextResponse.json({ appointments });
  } catch (err) {
    console.error("GET /api/account/appointments failed:", err);
    return NextResponse.json({ error: "Failed to load your viewing requests." }, { status: 500 });
  }
}
