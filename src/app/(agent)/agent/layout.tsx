import { redirect } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/core/db";
import { getFreshUser } from "@/lib/auth/server/session";
import { isLicenseVerificationActive } from "@/lib/auth/permissions";
import { AgentShell } from "@/components/agent/agent-shell";
import { resolveTierBadge } from "@/features/member-tier-management";

export const metadata = { title: { default: "Agent Hub", template: "%s | PropertyZentra Agent Hub" } };

/**
 * Agent Portal guard (RBAC boundary):
 *  - signed-in, account not suspended
 *  - role AGENT with an APPROVED agent application
 * Suspended agents are bounced to their account page.
 */
export default async function AgentLayout({ children }: { children: React.ReactNode }) {
  const user = await getFreshUser();
  if (!user) redirect("/login?callbackUrl=/agent");
  if (user.status !== "ACTIVE") redirect("/login?error=ACCOUNT_SUSPENDED");

  if (user.role === "ADMIN") redirect("/admin");
  if (user.role !== "AGENT" || user.agentStatus !== "APPROVED") redirect("/account/agent-application");

  const [newEnquiries, requestedViewings, pendingListings, newLeads, agentRecord] = await Promise.all([
    db.inquiry.count({ where: { agentId: user.id, status: "NEW" } }),
    db.appointment.count({ where: { agentId: user.id, status: "REQUESTED" } }),
    db.property.count({ where: { agentId: user.id, status: { in: ["PENDING", "REJECTED"] } } }),
    db.lead.count({ where: { agentId: user.id, status: "NEW" } }),
    db.user.findUnique({ where: { id: user.id }, select: { agency: true } }),
  ]);

  const tierBadge = await resolveTierBadge(user.id, "AGENT");
  const verified = isLicenseVerificationActive(user);

  return (
    <AgentShell
      user={{ name: user.name, email: user.email, agency: agentRecord?.agency ?? null, tierBadge }}
      badges={{ newEnquiries, requestedViewings, pendingListings, newLeads }}
    >
      {!verified && (
        <div className="mb-4 rounded-lg border border-bronze/30 bg-bronze-50 p-4 text-sm" role="status">
          <p className="font-medium text-bronze-dark">LPEPH verification required</p>
          <p className="mt-1 text-muted-foreground">Verify your registration to publish listings, receive leads and use the agent assistant.</p>
          <Link href="/agent/profile" className="mt-2 inline-block font-medium text-bronze-dark underline underline-offset-4">
            Verify with LPEPH
          </Link>
        </div>
      )}
      {children}
    </AgentShell>
  );
}
