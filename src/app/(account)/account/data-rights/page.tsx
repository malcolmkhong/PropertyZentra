import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { db } from "@/lib/core/db";
import { getSessionUser } from "@/lib/auth/server/session";
import { PageHeader } from "@/components/layout/page-header";
import { DataRightsPanel } from "./_components/data-rights-panel";

export const metadata: Metadata = {
  title: "My Data Rights",
  description: "Download a copy of your data or request deletion of your personal data.",
};

export default async function AccountDataRightsPage() {
  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect("/login?callbackUrl=/account/data-rights");

  const user =
    (sessionUser.id
      ? await db.user.findUnique({ where: { id: sessionUser.id }, select: { id: true } })
      : null) ??
    (await db.user.findUnique({ where: { email: sessionUser.email }, select: { id: true } }));
  if (!user) redirect("/login?callbackUrl=/account/data-rights");

  return (
    <>
      <PageHeader
        title="My data rights"
        description="Under Malaysia's PDPA you can ask for a copy of your personal data or ask us to delete it."
        crumbs={[{ label: "My Account", href: "/account" }, { label: "Data Rights" }]}
      />
      <div className="mt-6 max-w-3xl">
        <DataRightsPanel />
      </div>
    </>
  );
}
