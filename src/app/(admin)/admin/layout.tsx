/**
 * [INPUT]: depends on fresh admin session, getModerationCounts() and collectSystemStatus()
 * [OUTPUT]: renders the guarded admin shell with moderation counts and aiErrors derived from failing + misconfigured status components
 * [POS]: admin layout boundary; badge uses the same central status report as the overview and incident banner
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { redirect } from "next/navigation";
import { getFreshUser } from "@/lib/auth/server/session";
import { AdminShell } from "@/components/admin/admin-shell";
import { getModerationCounts } from "./_components/moderation-counts";
import { collectSystemStatus } from "@/lib/core/pipeline-status";

export const metadata = { title: { default: "Admin", template: "%s | PropertyZentra Admin" } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getFreshUser();
  if (!user) redirect("/login?callbackUrl=/admin");
  if (user.status !== "ACTIVE") redirect("/login?error=ACCOUNT_SUSPENDED");
  if (user.role !== "ADMIN") redirect("/account");

  const [moderationCounts, system] = await Promise.all([
    getModerationCounts(),
    collectSystemStatus(),
  ]);
  const aiErrors = system.counts.failing + system.counts.misconfigured;

  return (
    <AdminShell
      user={{ name: user.name, email: user.email }}
      badges={{ ...moderationCounts, aiErrors }}
    >
      {children}
    </AdminShell>
  );
}
