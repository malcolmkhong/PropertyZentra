import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getFreshUser } from "@/lib/auth/server/session";
import { PageHeader } from "@/components/layout/page-header";
import { HelpCenter } from "@/components/shared/help-center";

export const metadata: Metadata = { title: "Agent Help & Support" };

export default async function AgentHelpPage() {
  const user = await getFreshUser();
  if (!user) redirect("/login?callbackUrl=/agent/help");

  return (
    <>
      <PageHeader
        title="Help & support"
        description="Find an answer, ask PropertyZentra, or contact our team when you need a person."
        crumbs={[{ label: "Agent Portal", href: "/agent" }, { label: "Help & support" }]}
      />
      <div className="mt-6">
        <HelpCenter role="agent" />
      </div>
    </>
  );
}
