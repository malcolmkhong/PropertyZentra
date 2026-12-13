import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { db } from "@/lib/core/db";
import { getSessionUser } from "@/lib/auth/server/session";
import { PageHeader } from "@/components/layout/page-header";
import { HomeSearchMemoryForm } from "./_components/home-search-memory-form";

export const metadata: Metadata = { title: "My Home Search Memory" };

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
        title="My home search memory"
        description="Review what PropertyZentra remembers about your search. Confirm suggestions before your AI assistant can use them."
        crumbs={[{ label: "My Account", href: "/account" }, { label: "Home Search Memory" }]}
      />
      <div className="mt-6 max-w-3xl">
        <HomeSearchMemoryForm />
      </div>
    </>
  );
}
