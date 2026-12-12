import type { Metadata } from "next";
import { NotificationsPanel } from "@/components/shared/notifications-panel";

export const metadata: Metadata = { title: "Notifications" };

/** The admin's own notifications (the header bell): AI outages (urgent), approval requests, system events. */
export default function AdminNotificationsPage() {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <div>
        <h2 className="font-serif text-xl font-semibold tracking-tight">Notifications</h2>
        <p className="mt-1 text-sm text-muted-foreground">AI assistant outages, approval requests and system events.</p>
      </div>
      <NotificationsPanel />
    </div>
  );
}
