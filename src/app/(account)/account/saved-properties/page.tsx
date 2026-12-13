import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { redirect } from "next/navigation";
import { db } from "@/lib/core/db";
import { getSessionUser } from "@/lib/auth/server/session";
import { formatDate, formatRM, formatSqft, parseList, labelize } from "@/lib/core/format";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Bath, BedDouble, Car, Heart, MapPin, Ruler, StickyNote } from "lucide-react";
import { RemoveSavedPropertyButton } from "./_components/remove-button";

export const metadata: Metadata = {
  title: "Saved Properties",
  description:
    "Your saved PropertyZentra listings — shortlist subsale properties, track asking prices and organise notes before you view.",
};

export default async function SavedPropertiesPage() {
  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect("/login?callbackUrl=/account/saved-properties");

  const user =
    (sessionUser.id
      ? await db.user.findUnique({ where: { id: sessionUser.id }, select: { id: true } })
      : null) ??
    (await db.user.findUnique({ where: { email: sessionUser.email }, select: { id: true } }));
  if (!user) redirect("/login?callbackUrl=/account/saved-properties");

  const items = await db.savedProperty.findMany({
    where: { userId: user.id },
    include: {
      property: {
        select: {
          id: true,
          slug: true,
          title: true,
          price: true,
          listingType: true,
          images: true,
          builtUp: true,
          bedrooms: true,
          bathrooms: true,
          carParks: true,
          propertyType: true,
          address: true,
          area: { select: { name: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return (
    <>
      <PageHeader
        title="Saved Properties"
        description={
          items.length > 0
            ? `${items.length} listing${items.length === 1 ? "" : "s"} on your shortlist. Prices shown are current asking prices.`
            : "Keep a shortlist of listings worth a second look."
        }
        crumbs={[{ label: "My Account", href: "/account" }, { label: "Saved Properties" }]}
      />

      <div className="mt-6">
        {items.length === 0 ? (
          <EmptyState
            icon={Heart}
            title="No saved properties yet"
            description="Tap the heart on any listing to shortlist it here. Saved listings keep their current asking price so you can track movements."
            action={
              <Button asChild>
                <Link href="/properties">Browse listings</Link>
              </Button>
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((saved) => {
              const property = saved.property;
              const images = parseList<string>(property.images);
              const coverImage = images[0];
              const isRent = property.listingType === "RENT";
              return (
                <RemoveSavedPropertyButton key={saved.id} propertyId={property.id} title={property.title}>
                  <article className="flex h-full flex-col overflow-hidden rounded-lg border bg-card shadow-sm">
                    <Link
                      href={`/property/${property.slug}`}
                      className="relative block aspect-[16/10] overflow-hidden bg-muted"
                    >
                      {coverImage ? (
                        <Image
                          src={coverImage}
                          alt={property.title}
                          fill
                          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                          className="object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                          No image
                        </div>
                      )}
                      <div className="absolute left-2.5 top-2.5">
                        <Badge className={isRent ? "bg-charcoal text-white" : "bg-bronze text-white hover:bg-bronze"}>
                          {isRent ? "For Rent" : "For Sale"}
                        </Badge>
                      </div>
                      <div className="absolute bottom-2.5 left-2.5 rounded-md bg-charcoal/85 px-2.5 py-1 backdrop-blur">
                        <span className="font-serif text-sm font-semibold text-white">
                          {formatRM(property.price)}
                          {isRent && <span className="text-xs font-normal text-white/70"> /month</span>}
                        </span>
                      </div>
                    </Link>

                    <div className="flex flex-1 flex-col p-4">
                      <Link
                        href={`/property/${property.slug}`}
                        className="line-clamp-2 text-sm font-medium leading-snug transition-colors hover:text-bronze-dark"
                      >
                        {property.title}
                      </Link>
                      <p className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground">
                        <MapPin className="h-3 w-3 shrink-0" />
                        <span className="line-clamp-1">{property.area?.name ? `${property.area.name} · ${property.address}` : property.address}</span>
                      </p>

                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <BedDouble className="h-3.5 w-3.5" />
                          {property.bedrooms} bd
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Bath className="h-3.5 w-3.5" />
                          {property.bathrooms} ba
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Car className="h-3.5 w-3.5" />
                          {property.carParks} cp
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Ruler className="h-3.5 w-3.5" />
                          {formatSqft(property.builtUp)}
                        </span>
                        <span>{labelize(property.propertyType)}</span>
                      </div>

                      {saved.note && (
                        <div className="mt-3 flex items-start gap-2 rounded-md border border-bronze/30 bg-bronze-50 p-2.5">
                          <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-bronze-dark" />
                          <p className="text-xs leading-relaxed text-bronze-dark">{saved.note}</p>
                        </div>
                      )}

                      <div className="mt-auto flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
                        <span>Saved {formatDate(saved.createdAt)}</span>
                        <Link href={`/property/${property.slug}`} className="font-medium text-bronze-dark hover:underline">
                          View listing
                        </Link>
                      </div>
                    </div>
                  </article>
                </RemoveSavedPropertyButton>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
