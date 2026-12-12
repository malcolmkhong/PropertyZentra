"use client";

/** Compare view: one summary card per compared listing (image, remove button, title, area, price, psf and size). */
import Image from "next/image";
import Link from "next/link";
import { MapPin, X } from "lucide-react";
import { formatRM, formatSqft, parseList } from "@/lib/core/format";
import { pricePerSqft, type CompareItem } from "@/components/property/compare/compare-types";

export function CompareSummaryCards({
  items,
  onRemove,
}: {
  items: CompareItem[];
  onRemove: (slug: string) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((p) => {
        const coverImage = parseList<string>(p.images)[0];
        const psf = pricePerSqft(p);
        return (
          <div key={p.id} className="overflow-hidden rounded-lg border bg-card shadow-sm">
            <div className="relative aspect-[16/9] bg-muted">
              {coverImage ? (
                <Image src={coverImage} alt={p.title} fill sizes="(max-width: 640px) 100vw, 33vw" className="object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-muted-foreground">No image</div>
              )}
              <button
                type="button"
                aria-label={`Remove ${p.title} from comparison`}
                onClick={() => onRemove(p.slug)}
                className="absolute right-2.5 top-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-foreground shadow-sm backdrop-blur transition-colors hover:bg-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4">
              <Link
                href={`/property/${p.slug}`}
                className="line-clamp-2 text-sm font-medium leading-snug hover:text-bronze-dark"
              >
                {p.title}
              </Link>
              <p className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground">
                <MapPin className="h-3 w-3" aria-hidden />
                <span className="line-clamp-1">{p.area?.name ?? p.address ?? "—"}</span>
              </p>
              <p className="mt-2.5 font-serif text-lg font-semibold text-foreground">
                {formatRM(p.price)}
                {p.listingType === "RENT" && <span className="text-xs font-normal text-muted-foreground"> /mo</span>}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {psf != null ? `${formatRM(psf)}/sqft · ` : ""}
                {formatSqft(p.builtUp)}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
