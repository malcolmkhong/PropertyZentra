import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { db } from "@/lib/core/db";
import { getSessionUser } from "@/lib/auth/server/session";
import { PageHeader } from "@/components/layout/page-header";
import { PortalSettingsForm } from "@/components/shared/portal-settings-form";

export const metadata: Metadata = { title: "Settings" };

export default async function AccountSettingsPage() {
  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect("/login?callbackUrl=/account/settings");

  const user =
    (sessionUser.id
      ? await db.user.findUnique({ where: { id: sessionUser.id }, select: { id: true } })
      : null) ??
    (await db.user.findUnique({ where: { email: sessionUser.email }, select: { id: true } }));
  if (!user) redirect("/login?callbackUrl=/account/settings");

  return (
    <>
      <PageHeader
        title="Settings"
        description="Adjust how PropertyZentra replies and remembers your preferences."
        crumbs={[{ label: "My Account", href: "/account" }, { label: "Settings" }]}
      />
      <div className="mt-6 max-w-3xl">
        <PortalSettingsForm userId={user.id} role="member" />
      </div>
    </>
  );
}
