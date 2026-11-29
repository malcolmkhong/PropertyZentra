import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getFreshUser } from "@/lib/session";
import { AdminShell } from "@/components/admin/admin-shell";

export const metadata = { title: { default: "Admin", template: "%s | RumahIQ Admin" } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getFreshUser();
  if (!user) redirect("/login?callbackUrl=/admin");
  if (user.role !== "ADMIN") redirect("/account");

  const [pendingListings, pendingAgents, newEnquiries] = await Promise.all([
    db.property.count({ where: { status: { in: ["PENDING", "REJECTED"] } } }),
    db.user.count({ where: { agentStatus: "PENDING" } }),
    db.inquiry.count({ where: { status: "NEW" } }),
  ]);

  return (
    <AdminShell user={{ name: user.name, email: user.email }} badges={{ pendingListings, pendingAgents, newEnquiries }}>
      {children}
    </AdminShell>
  );
}
