import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/core/db";
import { getSessionUser } from "@/lib/auth/server/session";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { BookmarkCheck } from "lucide-react";
import { SavedSearchRow } from "./_components/search-row";

export const metadata: Metadata = {
  title: "Saved Searches",
  description:
    "Your saved PropertyZentra searches — re-run filtered property searches anytime and enable email alerts for new matches.",
};

export default async function SavedSearchesPage() {
  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect("/login?callbackUrl=/account/saved-searches");

  const user =
    (sessionUser.id
      ? await db.user.findUnique({ where: { id: sessionUser.id }, select: { id: true } })
      : null) ??
    (await db.user.findUnique({ where: { email: sessionUser.email }, select: { id: true } }));
  if (!user) redirect("/login?callbackUrl=/account/saved-searches");

  const items = await db.savedSearch.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
  });

  return (
    <>
      <PageHeader
        title="Saved Searches"
        description={
          items.length > 0
            ? `${items.length} search${items.length === 1 ? "" : "es"} saved. Re-run them anytime or turn on email alerts for new matches.`
            : "Save your current search from the listings page — apply filters, then hit Save search."
        }
        crumbs={[{ label: "My Account", href: "/account" }, { label: "Saved Searches" }]}
      />

      <div className="mt-6">
        {items.length === 0 ? (
          <EmptyState
            icon={BookmarkCheck}
            title="No saved searches yet"
            description="Save your current search from the listings page — apply your filters, then hit Save search. You can re-run it here with one click."
            action={
              <Button asChild>
                <Link href="/properties">Browse listings</Link>
              </Button>
            }
          />
        ) : (
          <div className="flex flex-col gap-3">
            {items.map((search) => (
              <SavedSearchRow
                key={search.id}
                id={search.id}
                name={search.name}
                query={search.query}
                alertsEnabled={search.alertsEnabled}
                createdAt={search.createdAt.toISOString()}
              />
            ))}
          </div>
        )}
      </div>
    </>
  );
}
