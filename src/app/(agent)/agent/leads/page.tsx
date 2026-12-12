import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { getFreshUser } from "@/lib/auth/server/session";
import { LeadsManager } from "./_components/leads-manager";

export const metadata: Metadata = { title: "Leads" };

export default async function AgentLeadsPage() {
  const user = await getFreshUser();
  if (!user) return null;

  const leads = await db.lead.findMany({
    where: { agentId: user.id },
    orderBy: { updatedAt: "desc" },
  });

  return <LeadsManager leads={leads} />;
}
