import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireActiveUser } from "@/lib/auth/server/session";

export const dynamic = "force-dynamic";

/**
 * GET /api/notifications — the session user's notifications (all roles).
 * Query: ?unread=1
 */
export async function GET(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const unreadOnly = req.nextUrl.searchParams.get("unread") === "1";
    const notifications = await db.notification.findMany({
      where: { userId: user.id, ...(unreadOnly ? { read: false } : {}) },
      orderBy: { createdAt: "desc" },
      take: 60,
    });
    const unreadCount = await db.notification.count({ where: { userId: user.id, read: false } });

    return NextResponse.json({ notifications, unreadCount });
  } catch (err) {
    console.error("GET /api/notifications failed:", err);
    return NextResponse.json({ error: "Failed to load notifications." }, { status: 500 });
  }
}

/** POST /api/notifications — mark all as read. */
export async function POST() {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  await db.notification.updateMany({
    where: { userId: user.id, read: false },
    data: { read: true, readAt: new Date() },
  });

  return NextResponse.json({ ok: true });
}
