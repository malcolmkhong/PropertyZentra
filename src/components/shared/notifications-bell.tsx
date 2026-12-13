"use client";

/**
 * The bell in the portal header (agent, admin): unread notifications, read when the page loads and
 * again when the window regains focus. An unread urgent notification (an AI outage for admins —
 * URGENT_NOTIFICATION_TYPES) turns the badge red and says so to screen readers.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { cn } from "@/lib/core/utils";

/** Notification types shown as urgent (red) in the bell and the list. */
export const URGENT_NOTIFICATION_TYPES: ReadonlySet<string> = new Set(["AI_INCIDENT"]);

type Unread = { count: number; urgent: boolean };

/** Count of unread notifications and whether one of them is urgent. */
export function unreadSummary(notifications: readonly { type: string }[], unreadCount: number): Unread {
  return { count: unreadCount, urgent: notifications.some((notification) => URGENT_NOTIFICATION_TYPES.has(notification.type)) };
}

function useUnreadNotifications(): Unread {
  const [unread, setUnread] = useState<Unread>({ count: 0, urgent: false });
  useEffect(() => {
    let isCurrent = true;
    const load = () =>
      fetch("/api/notifications?unread=1")
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => {
          if (isCurrent && data && typeof data === "object" && "unreadCount" in data && typeof data.unreadCount === "number") {
            const notifications = "notifications" in data && Array.isArray(data.notifications) ? data.notifications as { type: string }[] : [];
            setUnread(unreadSummary(notifications, data.unreadCount));
          }
        })
        .catch(() => {});
    void load();
    window.addEventListener("focus", load);
    return () => {
      isCurrent = false;
      window.removeEventListener("focus", load);
    };
  }, []);
  return unread;
}

export function NotificationsBell({ href }: { href: string }) {
  const { count, urgent } = useUnreadNotifications();
  const label = `Notifications${count > 0 ? ` (${count} unread${urgent ? ", urgent" : ""})` : ""}`;
  return (
    <Link href={href} className="relative rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={label} title={label}>
      <Bell className={cn("h-4 w-4", urgent && "text-destructive")} />
      {count > 0 && (
        <span className={cn("absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold text-white", urgent ? "bg-destructive" : "bg-bronze")} aria-hidden>
          {count > 9 ? "9+" : count}
        </span>
      )}
    </Link>
  );
}
