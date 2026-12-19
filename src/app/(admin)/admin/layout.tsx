import { redirect } from "next/navigation";
import { db } from "@/lib/core/db";
import { getFreshUser } from "@/lib/auth/server/session";
import { AdminShell } from "@/components/admin/admin-shell";
import { getModerationCounts } from "./_components/moderation-counts";

export const metadata = { title: { default: "Admin", template: "%s | PropertyZentra Admin" } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getFreshUser();
  if (!user) redirect("/login?callbackUrl=/admin");
  if (user.status !== "ACTIVE") redirect("/login?error=ACCOUNT_SUSPENDED");
  if (user.role !== "ADMIN") redirect("/account");

  const [moderationCounts, aiErrorAgents, failedRuns] = await Promise.all([
    getModerationCounts(),
    db.aiAgent.count({ where: { status: "ERROR" } }),
    db.workflowRun.count({
      where: { status: { in: ["FAILED", "PARTIAL"] }, startedAt: { gte: new Date(Date.now() - 24 * 3600 * 1000) } },
    }),
  ]);

  return (
    <AdminShell
      user={{ name: user.name, email: user.email }}
      badges={{ ...moderationCounts, aiErrors: aiErrorAgents + failedRuns }}
    >
      {children}
    </AdminShell>
  );
}
