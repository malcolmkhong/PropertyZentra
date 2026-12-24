/**
 * [INPUT]: depends on session state, saved-property API, formatting helpers and the client analytics gateway
 * [OUTPUT]: exports PropertyCard, PropertyCardData, COMPARE_KEY and MAX_COMPARE with save/compare actions and consent-gated save events
 * [POS]: shared listing card used by listings, search and similar-property sections
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useSession } from "@/lib/auth/client/use-session";
import { toast } from "sonner";
import { BedDouble, Bath, Car, Ruler, Heart, ArrowLeftRight, BadgeCheck, MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/core/utils";
import { parseList, formatSqft, labelize, formatRM } from "@/lib/core/format";
import { apiJson, ApiError } from "@/lib/core/api-client";
import { captureClientEvent } from "@/lib/analytics/client";

/** localStorage key holding the slugs picked for the property comparison page. */
export const COMPARE_KEY = "propertyzentra:compare";
/** Most properties the comparison page shows side by side. */
export const MAX_COMPARE = 3;

/** ❤ / ⇄ on the photo: 32 px with a mouse, 44 px tap targets on touch screens (coarse pointer). */
const CARD_ICON_BUTTON =
  "flex h-8 w-8 items-center justify-center rounded-full bg-white/90 shadow-sm backdrop-blur transition-colors hover:bg-white [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11";

export type PropertyCardData = {
  id: string;
  slug: string;
  title: string;
  price: number;
  originalPrice?: number | null;
  psf?: number | null;
  listingType: string;
  propertyType: string;
  tenure: string;
  bedrooms: number;
  bathrooms: number;
  carParks: number;
  builtUp: number;
  address: string;
  images: string;
  featured?: boolean;
  verification?: string;
  status?: string;
  areaName?: string | null;
  projectName?: string | null;
};

export function PropertyCard({ property, className, compact = false }: { property: PropertyCardData; className?: string; compact?: boolean }) {
  const { data: session } = useSession();
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const images = parseList<string>(property.images);
  const coverImage = images[0];
  const isRent = property.listingType === "RENT";
  const isPriceReduced = property.originalPrice && property.originalPrice > property.price;

  const toggleSave = async (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (!session?.user) {
      toast.error("Sign in to save properties", { description: "Create a free account to build your watchlist." });
      return;
    }
    setSaving(true);
    try {
      if (!saved) {
        try {
          await apiJson("/api/saved-properties", { method: "POST", body: JSON.stringify({ propertyId: property.id }) });
          void captureClientEvent("property_saved", { property_id: property.id, listing_type: property.listingType, property_type: property.propertyType });
          toast.success("Saved to your watchlist");
        } catch (error) {
          if (!(error instanceof ApiError && error.status === 409)) throw error;
          toast.info("Already in your saved properties");
        }
        setSaved(true);
      } else {
        await apiJson(`/api/saved-properties?propertyId=${property.id}`, { method: "DELETE" });
        void captureClientEvent("property_unsaved", { property_id: property.id, listing_type: property.listingType });
        toast.success("Removed from saved properties");
        setSaved(false);
      }
    } catch {
      toast.error("Could not update saved properties");
    } finally {
      setSaving(false);
    }
  };

  const addToCompare = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    try {
      const comparedSlugs: string[] = JSON.parse(localStorage.getItem(COMPARE_KEY) || "[]");
      if (comparedSlugs.includes(property.slug)) {
        toast.info("Already in comparison");
        return;
      }
      if (comparedSlugs.length >= MAX_COMPARE) {
        toast.error(`Comparison is limited to ${MAX_COMPARE} properties`, { description: "Open the comparison page to manage your selection." });
        return;
      }
      comparedSlugs.push(property.slug);
      localStorage.setItem(COMPARE_KEY, JSON.stringify(comparedSlugs));
      toast.success(`Added to compare (${comparedSlugs.length}/${MAX_COMPARE})`, {
        description: property.title,
        action: { label: "Open", onClick: () => (window.location.href = "/compare") },
      });
    } catch {
      toast.error("Could not add to comparison");
    }
  };

  return (
    <article
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-lg border bg-card shadow-sm transition-shadow hover:shadow-md",
        className
      )}
    >
      <Link href={`/property/${property.slug}`} className="flex flex-1 flex-col focus-visible:outline-none">
      <div className="relative aspect-[16/10] overflow-hidden bg-muted">
        {coverImage ? (
          <Image
            src={coverImage}
            alt={property.title}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-muted-foreground">No image</div>
        )}
        <div data-slot="property-card-badges" className="absolute left-2.5 top-2.5 flex max-w-[calc(100%-5.875rem)] flex-wrap gap-1.5 [@media(pointer:coarse)]:max-w-[calc(100%-7.25rem)]">
          <Badge className={cn(isRent ? "bg-charcoal text-white" : "bg-bronze text-white hover:bg-bronze")}>
            {isRent ? "For Rent" : "For Sale"}
          </Badge>
          {property.featured && <Badge variant="outline" className="border-white/70 bg-charcoal/70 text-white backdrop-blur">Featured</Badge>}
          {isPriceReduced && <Badge className="bg-emerald-700 text-white hover:bg-emerald-700">Price Reduced</Badge>}
        </div>
        <div className="absolute bottom-2.5 left-2.5 rounded-md bg-charcoal/85 px-2.5 py-1 backdrop-blur">
          <span className="font-serif text-sm font-semibold text-white">
            {formatRM(property.price)}
            {isRent && <span className="text-xs font-normal text-white/70"> /month</span>}
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 text-sm font-medium leading-snug text-foreground group-hover:text-bronze-dark">
            {property.title}
          </h3>
          {property.verification === "VERIFIED" && (
            <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-bronze" aria-label="Verified listing" />
          )}
        </div>
        <p className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground">
          <MapPin className="h-3 w-3" />
          <span className="line-clamp-1">{property.address}</span>
        </p>

        {!compact && (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1"><BedDouble className="h-3.5 w-3.5" />{property.bedrooms} bd</span>
            <span className="inline-flex items-center gap-1"><Bath className="h-3.5 w-3.5" />{property.bathrooms} ba</span>
            <span className="inline-flex items-center gap-1"><Car className="h-3.5 w-3.5" />{property.carParks} cp</span>
            <span className="inline-flex items-center gap-1"><Ruler className="h-3.5 w-3.5" />{formatSqft(property.builtUp)}</span>
          </div>
        )}

        <div className="mt-3 flex items-center justify-between border-t pt-3 text-xs">
          <span className="text-muted-foreground">{labelize(property.propertyType)} · {labelize(property.tenure)}</span>
          <span className="font-medium text-foreground">
            {property.psf ? `${formatRM(property.psf)}/sqft` : isRent && property.builtUp ? `${formatRM(property.price / property.builtUp)}/sqft` : ""}
          </span>
        </div>
      </div>
      </Link>
      <div data-slot="property-card-actions" className="absolute right-2.5 top-2.5 z-10 flex gap-1.5">
        <button
          type="button"
          onClick={toggleSave}
          disabled={saving}
          aria-label={saved ? "Remove from saved" : "Save property"}
          className={CARD_ICON_BUTTON}
        >
          <Heart className={cn("h-4 w-4 transition-colors", saved ? "fill-bronze text-bronze" : "text-foreground/70")} />
        </button>
        <button
          type="button"
          onClick={addToCompare}
          aria-label="Add to comparison"
          className={CARD_ICON_BUTTON}
        >
          <ArrowLeftRight className="h-4 w-4 text-foreground/70" />
        </button>
      </div>
    </article>
  );
}

export function PropertyCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-lg border bg-card shadow-sm">
      <div className="aspect-[16/10] animate-pulse bg-muted" />
      <div className="space-y-3 p-4">
        <div className="h-4 w-4/5 animate-pulse rounded bg-muted" />
        <div className="h-3 w-3/5 animate-pulse rounded bg-muted" />
        <div className="h-3 w-2/5 animate-pulse rounded bg-muted" />
      </div>
    </div>
  );
}
