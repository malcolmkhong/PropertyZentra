"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { timeAgo } from "@/lib/core/format";
import { apiJson } from "@/lib/core/api-client";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertTriangle, Bell, CheckCheck, Inbox, CalendarClock, Building2, UserRound, Info, Loader2 } from "lucide-react";
import { cn } from "@/lib/core/utils";
import { URGENT_NOTIFICATION_TYPES } from "./notifications-bell";

type Notification = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  read: boolean;
  readAt: Date | string | null;
  createdAt: Date | string;
};

const TYPE_ICON: Record<string, typeof Bell> = {
  ENQUIRY: Inbox,
  APPOINTMENT: CalendarClock,
  LISTING: Building2,
  ACCOUNT: UserRound,
  SYSTEM: Info,
  AI_INCIDENT: AlertTriangle,
};

const TYPE_BADGE: Record<string, string> = {
  ENQUIRY: "border-bronze-light bg-bronze-50 text-bronze-dark",
  APPOINTMENT: "border-emerald-200 bg-emerald-50 text-emerald-800",
  LISTING: "",
  ACCOUNT: "border-transparent bg-charcoal text-white",
  SYSTEM: "border-transparent bg-muted text-muted-foreground",
  AI_INCIDENT: "border-transparent bg-destructive text-white",
};

const TYPE_LABEL: Record<string, string> = {
  ENQUIRY: "Enquiry",
  APPOINTMENT: "Viewing",
  LISTING: "Listing",
  ACCOUNT: "Account",
  SYSTEM: "System",
  AI_INCIDENT: "Urgent",
};

export function NotificationsPanel() {
  const router = useRouter();
  const [items, setItems] = useState<Notification[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const [refreshKey, setRefreshKey] = useState(0);

  // initial load + reload after mark-read actions (refreshKey bump)
  useEffect(() => {
    let isCurrent = true;
    apiJson<{ notifications?: Notification[] }>("/api/notifications")
      .then((data) => {
        if (isCurrent && data.notifications) setItems(data.notifications);
      })
      .catch(() => {});
    return () => {
      isCurrent = false;
    };
  }, [refreshKey]);

  const reload = useCallback(() => setRefreshKey((key) => key + 1), []);

  async function markRead(notification: Notification, read: boolean) {
    setBusyId(notification.id);
    try {
      await apiJson(`/api/notifications/${notification.id}`, { method: "PATCH", body: JSON.stringify({ read }) });
    } catch {
      toast.error("Could not update the notification.");
      return;
    } finally {
      setBusyId(null);
    }
    reload();
    startTransition(() => router.refresh());
  }

  async function markAllRead() {
    try {
      await apiJson("/api/notifications", { method: "POST" });
    } catch {
      toast.error("Could not mark all as read.");
      return;
    }
    reload();
    startTransition(() => router.refresh());
    toast.success("All notifications marked as read");
  }

  if (items === null) {
    return (
      <div className="rounded-lg border bg-card p-4">
        <Skeleton className="h-4 w-40" />
        <div className="mt-4 flex flex-col gap-3">
          {[0, 1, 2].map((placeholder) => (
            <div key={placeholder} className="flex items-start gap-3">
              <Skeleton className="h-8 w-8 rounded-full" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-1/2" />
                <Skeleton className="h-3 w-3/4" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const unreadCount = items.filter((notification) => !notification.read).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {unreadCount > 0 ? `${unreadCount} unread notification${unreadCount > 1 ? "s" : ""}` : "You are all caught up."}
        </p>
        {unreadCount > 0 && (
          <Button variant="outline" size="sm" onClick={markAllRead}>
            <CheckCheck className="mr-1.5 h-4 w-4" /> Mark all read
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border bg-card px-6 py-14 text-center">
          <Bell className="h-10 w-10 text-muted-foreground/40" />
          <div>
            <p className="font-medium">No notifications yet</p>
            <p className="mt-1 text-sm text-muted-foreground">Activity on your account will show up here.</p>
          </div>
        </div>
      ) : (
        <ul className="flex flex-col overflow-hidden rounded-lg border bg-card" aria-label="Notifications">
          {items.map((notification) => {
            const Icon = TYPE_ICON[notification.type] ?? Bell;
            const urgent = URGENT_NOTIFICATION_TYPES.has(notification.type);
            return (
              <li
                key={notification.id}
                className={cn(
                  "flex items-start gap-3 border-b px-4 py-3.5 last:border-b-0",
                  !notification.read && (urgent ? "border-l-4 border-l-destructive bg-destructive/5" : "bg-bronze-50/40")
                )}
              >
                <span className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full", urgent ? "bg-destructive/10" : "bg-muted")}>
                  <Icon className={cn("h-4 w-4", urgent ? "text-destructive" : "text-bronze-dark")} aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className={cn("text-sm", notification.read ? "font-normal text-foreground/80" : "font-semibold")}>{notification.title}</p>
                    <span className={`inline-flex rounded-full border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${TYPE_BADGE[notification.type] ?? ""}`}>
                      {TYPE_LABEL[notification.type] ?? notification.type}
                    </span>
                    {!notification.read && <span className="h-1.5 w-1.5 rounded-full bg-bronze" aria-label="unread" />}
                  </div>
                  {notification.body && <p className="mt-0.5 text-sm text-muted-foreground">{notification.body}</p>}
                  <div className="mt-1.5 flex items-center gap-3">
                    <p className="text-xs text-muted-foreground">{timeAgo(notification.createdAt)}</p>
                    <button
                      onClick={() => markRead(notification, !notification.read)}
                      disabled={busyId === notification.id}
                      className="text-xs font-medium text-bronze-dark hover:underline disabled:opacity-50"
                    >
                      {busyId === notification.id ? <Loader2 className="h-3 w-3 animate-spin" /> : notification.read ? "Mark as unread" : "Mark as read"}
                    </button>
                    {notification.link && (
                      <Link href={notification.link} className="text-xs font-medium text-bronze-dark hover:underline">
                        Open
                      </Link>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
