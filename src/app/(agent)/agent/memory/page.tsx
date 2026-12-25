/**
 * [INPUT]: depends on Next metadata, getFreshUser guard, PageHeader and the shared HomeSearchMemoryForm client island
 * [OUTPUT]: renders the approved-agent AI memory page with proposal flow, agency-sharing status and memory badges
 * [POS]: server route of agent/memory; guards sign-in and delegates reads/writes to the shared memory client
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getFreshUser } from "@/lib/auth/server/session";
import { PageHeader } from "@/components/layout/page-header";
import { HomeSearchMemoryForm } from "@/components/memory/home-search-memory-form";

export const metadata: Metadata = { title: "Agent AI Memory" };

export default async function AgentMemoryPage() {
  const user = await getFreshUser();
  if (!user) redirect("/login?callbackUrl=/agent/memory");

  return (
    <>
      <PageHeader
        title="AI memory"
        description="Review your private agent memory and propose agency-shared facts for teammate confirmation."
        crumbs={[{ label: "Agent Portal", href: "/agent" }, { label: "AI Memory" }]}
      />
      <div className="mt-6 max-w-3xl">
        <HomeSearchMemoryForm />
      </div>
    </>
  );
}
