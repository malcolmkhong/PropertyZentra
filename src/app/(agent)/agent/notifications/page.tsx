import type { Metadata } from "next";
import { NotificationsPanel } from "@/components/shared/notifications-panel";

export const metadata: Metadata = { title: "Notifications" };

export default function AgentNotificationsPage() {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <div>
        <h2 className="font-serif text-xl font-semibold tracking-tight">Notifications</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Enquiries, viewing requests, listing reviews and account updates.
        </p>
      </div>
      <NotificationsPanel />
    </div>
  );
}
