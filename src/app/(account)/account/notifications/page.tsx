import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { NotificationsPanel } from "@/components/shared/notifications-panel";

export const metadata: Metadata = { title: "Notifications" };

export default function AccountNotificationsPage() {
  return (
    <>
      <PageHeader
        title="Notifications"
        description="Replies to your enquiries, viewing updates and account news."
        crumbs={[{ label: "My Account", href: "/account" }, { label: "Notifications" }]}
      />
      <div className="mt-6 max-w-2xl">
        <NotificationsPanel />
      </div>
    </>
  );
}
