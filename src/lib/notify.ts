import { db } from "@/lib/db";

export type NotificationType = "ENQUIRY" | "APPOINTMENT" | "LISTING" | "ACCOUNT" | "SYSTEM";

/**
 * Which User preference flag governs each notification category.
 * SYSTEM events (platform/automation notices) are always delivered.
 */
const PREF_BY_TYPE: Record<NotificationType, "notifyEnquiry" | "notifyAppointment" | "notifyListing" | "notifyAccount" | null> = {
  ENQUIRY: "notifyEnquiry",
  APPOINTMENT: "notifyAppointment",
  LISTING: "notifyListing",
  ACCOUNT: "notifyAccount",
  SYSTEM: null,
};

/**
 * In-portal notification. Every cross-portal event that a user/agent should
 * know about goes through here (new enquiry, appointment status change,
 * listing moderation result, account decisions...).
 *
 * Granular preferences are enforced centrally here — call sites never need to
 * check them. A user who opted out of a category simply does not receive it
 * (e.g. notifyEnquiry=false suppresses ENQUIRY notifications).
 */
export async function notifyUser(
  userId: string,
  n: { type: NotificationType; title: string; body?: string; link?: string }
) {
  if (!userId) return;
  try {
    const prefKey = PREF_BY_TYPE[n.type];
    if (prefKey) {
      const prefs = await db.user.findUnique({
        where: { id: userId },
        select: { notifyEnquiry: true, notifyAppointment: true, notifyListing: true, notifyAccount: true },
      });
      if (prefs && prefs[prefKey] === false) return; // opted out of this category
    }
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
