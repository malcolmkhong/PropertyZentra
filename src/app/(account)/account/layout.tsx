import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/session";
import { AccountSidebar } from "./account-sidebar";

export const metadata = { title: "My Account" };

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login?callbackUrl=/account");

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 lg:flex-row lg:px-8">
      <aside className="shrink-0 lg:w-64">
        <AccountSidebar name={user.name} email={user.email} role={user.role} />
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
