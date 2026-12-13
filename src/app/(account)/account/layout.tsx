import { redirect } from "next/navigation";
import { db } from "@/lib/core/db";
import { getSessionUser } from "@/lib/auth/server/session";
import { AccountShell, type AccountBadges } from "@/components/account/account-shell";
import { resolveTierBadge } from "@/features/member-tier-management";

// a template keeps the site suffix on the account pages (a plain string title would drop it for every child page)
export const metadata = { title: { default: "My Account", template: "%s | PropertyZentra" } };

/** Open enquiries whose latest message is from the agent (or staff): a reply the member hasn't answered yet. */
async function enquiriesWithNewReply(userId: string): Promise<number> {
  const open = await db.inquiry.findMany({
    where: { userId, status: { not: "RESOLVED" } },
    select: { messages: { orderBy: { createdAt: "desc" }, take: 1, select: { authorRole: true } } },
  });
  return open.filter((inquiry) => ["AGENT", "ADMIN"].includes(inquiry.messages[0]?.authorRole ?? "")).length;
}

/** Member area guard + the counts on its menu; the frame and menu are AccountShell. */
export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect("/login?callbackUrl=/account");

  // role-aware guard: admins belong in the admin console
  if (sessionUser.role === "ADMIN") redirect("/admin");

  const record = await db.user.findUnique({
    where: { email: sessionUser.email },
    select: { id: true, agentStatus: true },
  });

  const badges: AccountBadges = record
    ? await Promise.all([
        enquiriesWithNewReply(record.id),
        // same meaning as "upcoming" on the account overview: requested or scheduled
        db.appointment.count({ where: { userId: record.id, status: { in: ["REQUESTED", "SCHEDULED"] } } }),
        db.notification.count({ where: { userId: record.id, read: false } }),
      ]).then(([enquiryReplies, upcomingViewings, unreadNotifications]) => ({ enquiryReplies, upcomingViewings, unreadNotifications }))
    : { enquiryReplies: 0, upcomingViewings: 0, unreadNotifications: 0 };

  const tierBadge = record ? await resolveTierBadge(record.id, sessionUser.role as "USER" | "AGENT" | "ADMIN") : null;

  return (
    <AccountShell user={{ name: sessionUser.name, email: sessionUser.email, role: sessionUser.role, agentStatus: record?.agentStatus, tierBadge }} badges={badges}>
      {children}
    </AccountShell>
  );
}
