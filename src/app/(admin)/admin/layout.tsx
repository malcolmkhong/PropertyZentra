import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getFreshUser } from "@/lib/session";
import { AdminShell } from "@/components/admin/admin-shell";

export const metadata = { title: { default: "Admin", template: "%s | RumahIQ Admin" } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getFreshUser();
  if (!user) redirect("/login?callbackUrl=/admin");
  if (user.role !== "ADMIN") redirect("/account");

  const [pendingListings, pendingAgents, newEnquiries, pendingApprovals, aiErrorAgents, failedRuns] = await Promise.all([
    db.property.count({ where: { status: { in: ["PENDING", "REJECTED"] } } }),
    db.user.count({ where: { agentStatus: "PENDING" } }),
    db.inquiry.count({ where: { status: "NEW" } }),
    db.approval.count({ where: { status: "PENDING" } }),
    db.aiAgent.count({ where: { status: "ERROR" } }),
    db.workflowRun.count({
      where: { status: { in: ["FAILED", "PARTIAL"] }, startedAt: { gte: new Date(Date.now() - 24 * 3600 * 1000) } },
    }),
  ]);

  return (
    <AdminShell
      user={{ name: user.name, email: user.email }}
      badges={{
        pendingListings,
        pendingAgents,
        newEnquiries,
        pendingApprovals,
        aiErrors: aiErrorAgents + failedRuns,
      }}
    >
      {children}
    </AdminShell>
  );
}
