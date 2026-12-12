/** Suspense fallbacks for the property detail page (price intelligence + similar properties). */
import { Skeleton } from "@/components/ui/skeleton";
import { PropertyCardSkeleton } from "@/components/property/property-card";

export function PriceIntelSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border bg-card p-5">
          <Skeleton className="h-5 w-48" />
          <div className="mt-4 space-y-4">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        </div>
        <div className="rounded-lg border bg-card p-5">
          <Skeleton className="h-5 w-56" />
          <div className="mt-4 space-y-3">
            <Skeleton className="h-2.5 w-full" />
            <Skeleton className="h-2.5 w-4/5" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        </div>
      </div>
      <div className="rounded-lg border bg-card">
        <div className="border-b px-5 py-3.5">
          <Skeleton className="h-5 w-64" />
        </div>
        <div className="space-y-2.5 p-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-4 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function SimilarSkeleton() {
  return (
    <div className="mt-10" aria-hidden>
      <Skeleton className="mb-1.5 h-4 w-32" />
      <Skeleton className="mb-6 h-6 w-48" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <PropertyCardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}
