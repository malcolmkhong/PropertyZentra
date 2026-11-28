import { Skeleton } from "@/components/ui/skeleton";
import { PropertyCardSkeleton } from "@/components/property/property-card";

/** Skeleton for the results column while the streamed query resolves. */
export function ResultsSkeleton({ view }: { view: "grid" | "list" }) {
  return (
    <div className="space-y-4" aria-hidden>
      <div className="flex items-center justify-between rounded-lg border bg-card px-4 py-3">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-9 w-64" />
      </div>
      {view === "list" ? (
        <div className="space-y-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex overflow-hidden rounded-lg border bg-card">
              <Skeleton className="h-44 w-56 rounded-none" />
              <div className="flex-1 space-y-3 p-4">
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-4 w-2/5" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <PropertyCardSkeleton key={i} />
          ))}
        </div>
      )}
    </div>
  );
}
