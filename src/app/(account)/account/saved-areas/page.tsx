/**
 * [INPUT]: depends on account session user, Prisma savedArea/Area and RemoveSavedAreaButton
 * [OUTPUT]: renders the member Saved Areas page
 * [POS]: account saved-areas route; lists hydrated area cards with links and remove action
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MapPin } from "lucide-react";
import { db } from "@/lib/core/db";
import { getSessionUser } from "@/lib/auth/server/session";
import { formatRM } from "@/lib/core/format";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { RemoveSavedAreaButton } from "./_components/remove-saved-area-button";

export const metadata: Metadata = {
  title: "Saved Areas",
  description: "Areas you saved from PropertyZentra area guides for quick research access.",
};

export default async function SavedAreasPage() {
  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect("/login?callbackUrl=/account/saved-areas");
  const user =
    (sessionUser.id ? await db.user.findUnique({ where: { id: sessionUser.id }, select: { id: true } }) : null) ??
    (await db.user.findUnique({ where: { email: sessionUser.email }, select: { id: true } }));
  if (!user) redirect("/login?callbackUrl=/account/saved-areas");

  const items = await db.savedArea.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    include: { area: { select: { id: true, slug: true, name: true, state: true, medianPrice: true, medianPsf: true } } },
  });

  return (
    <>
      <PageHeader
        title="Saved Areas"
        description={items.length > 0 ? `${items.length} area${items.length === 1 ? "" : "s"} saved for research.` : "Save areas from area guides to compare them quickly."}
        crumbs={[{ label: "My Account", href: "/account" }, { label: "Saved Areas" }]}
      />
      <div className="mt-6">
        {items.length === 0 ? (
          <EmptyState
            icon={MapPin}
            title="No saved areas yet"
            description="Open any area guide and press Save area to keep it here."
            action={<Button asChild><Link href="/areas">Browse areas</Link></Button>}
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((saved) => (
              <article key={saved.id} className="flex flex-col gap-3 rounded-lg border bg-card p-4 shadow-sm">
                <div>
                  <Link href={`/areas/${saved.area.slug}`} className="font-semibold hover:text-bronze-dark hover:underline">
                    {saved.area.name}
                  </Link>
                  <p className="text-xs text-muted-foreground">{saved.area.state}</p>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div><dt className="text-muted-foreground">Median price</dt><dd className="font-medium">{saved.area.medianPrice != null ? formatRM(saved.area.medianPrice, { compact: true }) : "—"}</dd></div>
                  <div><dt className="text-muted-foreground">Median psf</dt><dd className="font-medium">{saved.area.medianPsf != null ? `RM ${saved.area.medianPsf}` : "—"}</dd></div>
                </dl>
                <div className="mt-auto flex gap-2">
                  <Button asChild size="sm" variant="outline" className="flex-1"><Link href={`/areas/${saved.area.slug}`}>Open guide</Link></Button>
                  <RemoveSavedAreaButton areaId={saved.areaId} name={saved.area.name} />
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
