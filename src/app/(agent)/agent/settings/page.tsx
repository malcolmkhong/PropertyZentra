import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getFreshUser } from "@/lib/auth/server/session";
import { PageHeader } from "@/components/layout/page-header";
import { PortalSettingsForm } from "@/components/shared/portal-settings-form";

export const metadata: Metadata = { title: "Agent Settings" };

export default async function AgentSettingsPage() {
  const user = await getFreshUser();
  if (!user) redirect("/login?callbackUrl=/agent/settings");

  return (
    <>
      <PageHeader
        title="Settings"
        description="Adjust how PropertyZentra replies and remembers your preferences."
        crumbs={[{ label: "Agent Portal", href: "/agent" }, { label: "Settings" }]}
      />
      <div className="mt-6 max-w-3xl">
        <PortalSettingsForm userId={user.id} role="agent" />
      </div>
    </>
  );
}
