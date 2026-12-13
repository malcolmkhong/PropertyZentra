import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { getSessionUser } from "@/lib/auth/server/session";
import { PageHeader } from "@/components/layout/page-header";
import { AgentApplicationCard } from "./_components/agent-application-card";

export const metadata: Metadata = { title: "Become an Agent" };

export default async function AgentApplicationPage() {
  const sessionUser = await getSessionUser();
  if (!sessionUser) return null;

  const record = await db.user.findUnique({
    where: { email: sessionUser.email },
    select: {
      role: true,
      agentStatus: true,
      agentAppliedAt: true,
      agentReviewedAt: true,
      agentReviewNote: true,
      agency: true,
      license: true,
      phone: true,
      bio: true,
    },
  });
  if (!record) return null;

  return (
    <>
      <PageHeader
        title="Become an Agent"
        description="Apply for an agent account to publish listings, receive enquiries and manage viewings on PropertyZentra."
        crumbs={[{ label: "My Account", href: "/account" }, { label: "Become an Agent" }]}
      />
      <div className="mt-6 max-w-2xl">
        <AgentApplicationCard
          role={record.role}
          agentStatus={record.agentStatus}
          agentAppliedAt={record.agentAppliedAt}
          agentReviewNote={record.agentReviewNote}
          defaults={{ agency: record.agency ?? "", license: record.license ?? "", phone: record.phone ?? "", bio: record.bio ?? "" }}
        />
      </div>
    </>
  );
}
