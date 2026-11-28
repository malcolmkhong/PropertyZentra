"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { BedDouble, Bath, Car, Ruler, Heart, ArrowLeftRight, BadgeCheck, MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { parseList, formatSqft, labelize, formatRM } from "@/lib/format";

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
  const img = images[0];
  const isRent = property.listingType === "RENT";
  const reduced = property.originalPrice && property.originalPrice > property.price;

  const toggleSave = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!session?.user) {
      toast.error("Sign in to save properties", { description: "Create a free account to build your watchlist." });
      return;
    }
    setSaving(true);
    try {
      if (!saved) {
        const res = await fetch("/api/saved-properties", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ propertyId: property.id }),
        });
        if (res.status === 409) toast.info("Already in your saved properties");
        else if (!res.ok) throw new Error();
        else toast.success("Saved to your watchlist");
        setSaved(true);
      } else {
        const res = await fetch(`/api/saved-properties?propertyId=${property.id}`, { method: "DELETE" });
        if (!res.ok) throw new Error();
        toast.success("Removed from saved properties");
        setSaved(false);
      }
    } catch {
      toast.error("Could not update saved properties");
    } finally {
      setSaving(false);
    }
  };

  const addToCompare = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      const list: string[] = JSON.parse(localStorage.getItem("rumahiq:compare") || "[]");
      if (list.includes(property.slug)) {
        toast.info("Already in comparison");
        return;
      }
      if (list.length >= 3) {
        toast.error("Comparison is limited to 3 properties", { description: "Open the comparison page to manage your selection." });
        return;
      }
      list.push(property.slug);
      localStorage.setItem("rumahiq:compare", JSON.stringify(list));
      toast.success(`Added to compare (${list.length}/3)`, {
        description: property.title,
        action: { label: "Open", onClick: () => (window.location.href = "/compare") },
      });
    } catch {
      toast.error("Could not add to comparison");
    }
  };

  return (
    <Link
      href={`/property/${property.slug}`}
      className={cn(
        "group flex flex-col overflow-hidden rounded-lg border bg-card shadow-sm transition-shadow hover:shadow-md",
        className
      )}
    >
      <div className="relative aspect-[16/10] overflow-hidden bg-muted">
        {img ? (
          <Image
            src={img}
            alt={property.title}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-muted-foreground">No image</div>
        )}
        <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
          <Badge className={cn(isRent ? "bg-charcoal text-white" : "bg-bronze text-white hover:bg-bronze")}>
            {isRent ? "For Rent" : "For Sale"}
          </Badge>
          {property.featured && <Badge variant="outline" className="border-white/70 bg-charcoal/70 text-white backdrop-blur">Featured</Badge>}
          {reduced && <Badge className="bg-emerald-700 text-white hover:bg-emerald-700">Price Reduced</Badge>}
        </div>
        <div className="absolute right-2.5 top-2.5 flex gap-1.5">
          <button
            onClick={toggleSave}
            disabled={saving}
            aria-label={saved ? "Remove from saved" : "Save property"}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/90 shadow-sm backdrop-blur transition-colors hover:bg-white"
          >
            <Heart className={cn("h-4 w-4 transition-colors", saved ? "fill-bronze text-bronze" : "text-foreground/70")} />
          </button>
          <button
            onClick={addToCompare}
            aria-label="Add to comparison"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/90 shadow-sm backdrop-blur transition-colors hover:bg-white"
          >
            <ArrowLeftRight className="h-4 w-4 text-foreground/70" />
          </button>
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

export function PropertySaveButton({ propertyId }: { propertyId: string }) {
  const { data: session } = useSession();
  const [saved, setSaved] = useState(false);
  const toggle = async () => {
    if (!session?.user) {
      toast.error("Sign in to save properties");
      return;
    }
    if (!saved) {
      const res = await fetch("/api/saved-properties", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ propertyId }),
      });
      if (res.ok) { setSaved(true); toast.success("Saved to your watchlist"); }
    } else {
      const res = await fetch(`/api/saved-properties?propertyId=${propertyId}`, { method: "DELETE" });
      if (res.ok) { setSaved(false); toast.success("Removed from saved properties"); }
    }
  };
  return (
    <Button variant="outline" onClick={toggle} className="w-full">
      <Heart className={cn("mr-2 h-4 w-4", saved && "fill-bronze text-bronze")} />
      {saved ? "Saved" : "Save property"}
    </Button>
  );
}
