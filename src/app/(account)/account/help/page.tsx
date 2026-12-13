import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/server/session";
import { PageHeader } from "@/components/layout/page-header";
import { HelpCenter } from "@/components/shared/help-center";

export const metadata: Metadata = { title: "Help & Support" };

export default async function AccountHelpPage() {
  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect("/login?callbackUrl=/account/help");

  return (
    <>
      <PageHeader
        title="Help & support"
        description="Find an answer, ask PropertyZentra, or contact our team when you need a person."
        crumbs={[{ label: "My Account", href: "/account" }, { label: "Help & support" }]}
      />
      <div className="mt-6">
        <HelpCenter role="member" />
      </div>
    </>
  );
}
