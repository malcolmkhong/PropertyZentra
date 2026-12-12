import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireActiveUser } from "@/lib/auth/server/session";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/notifications/[id] — mark one notification as read/unread.
 * body: { read: boolean }
 */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const body = (await req.json().catch(() => null)) as { read?: boolean } | null;
    const read = body?.read !== false;

    const notification = await db.notification.findUnique({
      where: { id },
      select: { id: true, userId: true },
    });
    if (!notification) return NextResponse.json({ error: "Notification not found." }, { status: 404 });
    if (notification.userId !== user.id) {
      return NextResponse.json({ error: "You can only update your own notifications." }, { status: 403 });
    }

    await db.notification.update({
      where: { id },
      data: { read, readAt: read ? new Date() : null },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PATCH /api/notifications/[id] failed:", err);
    return NextResponse.json({ error: "Failed to update the notification." }, { status: 500 });
  }
}
