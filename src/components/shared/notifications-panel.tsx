"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { timeAgo } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Bell, CheckCheck, Inbox, CalendarClock, Building2, UserRound, Info, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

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
};

const TYPE_BADGE: Record<string, string> = {
  ENQUIRY: "border-bronze-light bg-bronze-50 text-bronze-dark",
  APPOINTMENT: "border-emerald-200 bg-emerald-50 text-emerald-800",
  LISTING: "",
  ACCOUNT: "border-transparent bg-charcoal text-white",
  SYSTEM: "border-transparent bg-muted text-muted-foreground",
};

const TYPE_LABEL: Record<string, string> = {
  ENQUIRY: "Enquiry",
  APPOINTMENT: "Viewing",
  LISTING: "Listing",
  ACCOUNT: "Account",
  SYSTEM: "System",
};

export function NotificationsPanel() {
  const router = useRouter();
  const [items, setItems] = useState<Notification[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const [refreshKey, setRefreshKey] = useState(0);

  // initial load + reload after mark-read actions (refreshKey bump)
  useEffect(() => {
    let alive = true;
    fetch("/api/notifications")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (alive && data?.notifications) setItems(data.notifications as Notification[]);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  const reload = useCallback(() => setRefreshKey((k) => k + 1), []);

  async function markRead(n: Notification, read: boolean) {
    setBusyId(n.id);
    const res = await fetch(`/api/notifications/${n.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ read }),
    });
    setBusyId(null);
    if (!res.ok) {
      toast.error("Could not update the notification.");
      return;
    }
    reload();
    startTransition(() => router.refresh());
  }

  async function markAllRead() {
    const res = await fetch("/api/notifications", { method: "POST" });
    if (!res.ok) {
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
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-start gap-3">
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

  const unreadCount = items.filter((n) => !n.read).length;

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
          {items.map((n) => {
            const Icon = TYPE_ICON[n.type] ?? Bell;
            return (
              <li
                key={n.id}
                className={cn(
                  "flex items-start gap-3 border-b px-4 py-3.5 last:border-b-0",
                  !n.read && "bg-bronze-50/40"
                )}
              >
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted">
                  <Icon className="h-4 w-4 text-bronze-dark" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className={cn("text-sm", n.read ? "font-normal text-foreground/80" : "font-semibold")}>{n.title}</p>
                    <span className={`inline-flex rounded-full border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${TYPE_BADGE[n.type] ?? ""}`}>
                      {TYPE_LABEL[n.type] ?? n.type}
                    </span>
                    {!n.read && <span className="h-1.5 w-1.5 rounded-full bg-bronze" aria-label="unread" />}
                  </div>
                  {n.body && <p className="mt-0.5 text-sm text-muted-foreground">{n.body}</p>}
                  <div className="mt-1.5 flex items-center gap-3">
                    <p className="text-xs text-muted-foreground">{timeAgo(n.createdAt)}</p>
                    <button
                      onClick={() => markRead(n, !n.read)}
                      disabled={busyId === n.id}
                      className="text-xs font-medium text-bronze-dark hover:underline disabled:opacity-50"
                    >
                      {busyId === n.id ? <Loader2 className="h-3 w-3 animate-spin" /> : n.read ? "Mark as unread" : "Mark as read"}
                    </button>
                    {n.link && (
                      <Link href={n.link} className="text-xs font-medium text-bronze-dark hover:underline">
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
