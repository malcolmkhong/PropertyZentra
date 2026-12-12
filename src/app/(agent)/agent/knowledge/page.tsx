import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getFreshUser } from "@/lib/auth/server/session";
import { PageHeader } from "@/components/layout/page-header";
import { AgentKnowledge } from "./_components/agent-knowledge";

export const metadata: Metadata = { title: "Agent Knowledge" };

export default async function AgentKnowledgePage({
  searchParams,
}: {
  searchParams: Promise<{ topic?: string }>;
}) {
  const user = await getFreshUser();
  if (!user) redirect("/login?callbackUrl=/agent/knowledge");
  const { topic } = await searchParams;

  return (
    <>
      <PageHeader
        title="Knowledge"
        description="Practical guides for listing, sales, marketing, service and compliance."
        crumbs={[{ label: "Agent Portal", href: "/agent" }, { label: "Knowledge" }]}
      />
      <div className="mt-6">
        <AgentKnowledge initialTopic={topic} />
      </div>
    </>
  );
}
