import Image from "next/image";
import Link from "next/link";
import { MapPin, TrendingUp, TrendingDown } from "lucide-react";
import { formatRM } from "@/lib/format";
import { cn } from "@/lib/utils";

export type AreaCardData = {
  id: string;
  slug: string;
  name: string;
  state: string;
  city: string;
  image: string | null;
  medianPrice: number | null;
  medianPsf: number | null;
  rentalYield: number | null;
  yoyGrowth: number | null;
  volume12m: number | null;
  listings: number;
};

export function AreaCard({ area, className }: { area: AreaCardData; className?: string }) {
  const up = (area.yoyGrowth ?? 0) >= 0;

  return (
    <Link
      href={`/areas/${area.slug}`}
      className={cn(
        "group flex flex-col overflow-hidden rounded-lg border bg-card shadow-sm transition-shadow hover:shadow-md",
        className
      )}
    >
      <div className="relative aspect-[16/10] overflow-hidden bg-muted">
        {area.image ? (
          <Image
            src={area.image}
            alt={`${area.name}, ${area.city}`}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-muted-foreground">No photo available</div>
        )}
        <span className="absolute left-2.5 top-2.5 inline-flex items-center rounded-md bg-charcoal/85 px-2 py-1 text-[11px] font-medium text-white backdrop-blur">
          {area.state}
        </span>
        <span className="absolute bottom-2.5 right-2.5 rounded-md bg-charcoal/85 px-2 py-1 text-[11px] font-medium text-white backdrop-blur">
          {area.listings} {area.listings === 1 ? "listing" : "listings"}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <h3 className="font-serif text-lg font-semibold tracking-tight text-foreground group-hover:text-bronze-dark">
          {area.name}
        </h3>
        <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
          <MapPin className="h-3 w-3" aria-hidden />
          {area.city}, {area.state}
        </p>

        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
          <div>
            <dt className="text-muted-foreground">Median psf</dt>
            <dd className="mt-0.5 font-medium text-foreground">{area.medianPsf != null ? formatRM(area.medianPsf) : "—"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Median price</dt>
            <dd className="mt-0.5 font-medium text-foreground">{formatRM(area.medianPrice, { compact: true })}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Rental yield</dt>
            <dd className="mt-0.5 font-medium text-foreground">
              {area.rentalYield != null ? `${area.rentalYield.toFixed(1)}%` : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">12m volume</dt>
            <dd className="mt-0.5 font-medium text-foreground">{area.volume12m != null ? area.volume12m.toLocaleString("en-MY") : "—"}</dd>
          </div>
        </dl>

        <div className="mt-3 flex items-center justify-between border-t pt-3">
          <span className="text-xs text-muted-foreground">View area guide</span>
          {area.yoyGrowth != null && (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium",
                up ? "bg-emerald-50 text-emerald-700" : "bg-destructive/10 text-destructive"
              )}
            >
              {up ? <TrendingUp className="h-3.5 w-3.5" aria-hidden /> : <TrendingDown className="h-3.5 w-3.5" aria-hidden />}
              {up ? "+" : ""}
              {area.yoyGrowth.toFixed(1)}% YoY
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}

export function AreaCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-lg border bg-card shadow-sm">
      <div className="aspect-[16/10] animate-pulse bg-muted" />
      <div className="space-y-3 p-4">
        <div className="h-5 w-2/3 animate-pulse rounded bg-muted" />
        <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
        <div className="grid grid-cols-2 gap-2 pt-1">
          <div className="h-3 w-4/5 animate-pulse rounded bg-muted" />
          <div className="h-3 w-4/5 animate-pulse rounded bg-muted" />
          <div className="h-3 w-3/5 animate-pulse rounded bg-muted" />
          <div className="h-3 w-3/5 animate-pulse rounded bg-muted" />
        </div>
      </div>
    </div>
  );
}
