import { db } from "@/lib/db";

export type NotificationType = "ENQUIRY" | "APPOINTMENT" | "LISTING" | "ACCOUNT" | "SYSTEM";

/**
 * In-portal notification. Every cross-portal event that a user/agent should
 * know about goes through here (new enquiry, appointment status change,
 * listing moderation result, account decisions...).
 */
export async function notifyUser(
  userId: string,
  n: { type: NotificationType; title: string; body?: string; link?: string }
) {
  if (!userId) return;
  try {
    await db.notification.create({
      data: {
        userId,
        type: n.type,
        title: n.title,
        body: n.body ?? null,
        link: n.link ?? null,
      },
    });
  } catch (e) {
    console.error("[notify] failed to create notification:", e);
  }
}

export async function notifyMany(
  userIds: string[],
  n: { type: NotificationType; title: string; body?: string; link?: string }
) {
  await Promise.all(userIds.filter(Boolean).map((id) => notifyUser(id, n)));
}
