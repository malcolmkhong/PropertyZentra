/**
 * Notification helper — creates user-scoped Notification rows.
 * Used by the AI automation engine to surface failures so admins never have
 * to discover problems by accident ("有问题我也不知道" fix).
 */
import { db } from "@/lib/core/db";

export async function notifyAdmins(title: string, body: string | null, link?: string): Promise<void> {
  try {
    const admins = await db.user.findMany({
      where: { role: "ADMIN", status: "ACTIVE" },
      select: { id: true },
    });
    if (admins.length === 0) return;
    await db.notification.createMany({
      data: admins.map((a) => ({
        userId: a.id,
        type: "SYSTEM",
        title: title.slice(0, 180),
        body: body ? body.slice(0, 500) : null,
        link: link ?? null,
      })),
    });
  } catch {
    // notifications must never break the calling flow
  }
}

export type NotificationType = "ENQUIRY" | "APPOINTMENT" | "LISTING" | "ACCOUNT" | "SYSTEM";

/** Notify a single user (fire-and-forget, never throws). */
export async function notifyUser(
  userId: string,
  title: string,
  body: string | null,
  link?: string,
  type: NotificationType = "SYSTEM",
): Promise<void> {
  try {
    await db.notification.create({
      data: {
        userId,
        type,
        title: title.slice(0, 180),
        body: body ? body.slice(0, 500) : null,
        link: link ?? null,
      },
    });
  } catch {
    // ignore
  }
}
