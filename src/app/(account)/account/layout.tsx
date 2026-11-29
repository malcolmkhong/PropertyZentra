import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { AccountSidebar } from "./account-sidebar";

export const metadata = { title: "My Account" };

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect("/login?callbackUrl=/account");

  // role-aware guard: admins belong in the admin console
  if (sessionUser.role === "ADMIN") redirect("/admin");

  const record = await db.user.findUnique({
    where: { email: sessionUser.email },
    select: { agentStatus: true },
  });

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 lg:flex-row lg:px-8">
      <aside className="shrink-0 lg:w-64">
        <AccountSidebar name={sessionUser.name} email={sessionUser.email} role={sessionUser.role} agentStatus={record?.agentStatus} />
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
