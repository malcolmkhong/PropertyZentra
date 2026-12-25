/**
 * [INPUT]: depends on Next metadata, the active session guard and HomeSearchMemoryForm
 * [OUTPUT]: renders the account AI memory page with page header and client island
 * [POS]: server route of account/home-search; guards sign-in, then delegates all memory reads/writes to the client island
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { db } from "@/lib/core/db";
import { getSessionUser } from "@/lib/auth/server/session";
import { PageHeader } from "@/components/layout/page-header";
import { HomeSearchMemoryForm } from "@/components/memory/home-search-memory-form";

export const metadata: Metadata = { title: "AI Memory" };

export default async function AccountHomeSearchPage() {
  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect("/login?callbackUrl=/account/home-search");

  const user =
    (sessionUser.id
      ? await db.user.findUnique({ where: { id: sessionUser.id }, select: { id: true } })
      : null) ??
    (await db.user.findUnique({ where: { email: sessionUser.email }, select: { id: true } }));
  if (!user) redirect("/login?callbackUrl=/account/home-search");

  return (
    <>
      <PageHeader
        title="AI memory"
        description="Review and manage what the AI remembers for your account. Confirm suggestions before an assistant can use them."
        crumbs={[{ label: "My Account", href: "/account" }, { label: "AI Memory" }]}
      />
      <div className="mt-6 max-w-3xl">
        <HomeSearchMemoryForm />
      </div>
    </>
  );
}
