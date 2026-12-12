/** Market intelligence page: Suspense loading fallbacks (KPI row and generic card placeholder). */
import { StatCardSkeleton } from "@/components/shared/stat-card";
import { Skeleton } from "@/components/ui/skeleton";

export function KpiSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {[0, 1, 2, 3].map((i) => (
        <StatCardSkeleton key={i} />
      ))}
    </div>
  );
}

export function CardSkeleton({ h = 320 }: { h?: number }) {
  return (
    <div className="rounded-lg border bg-card p-6 shadow-sm">
      <Skeleton className="animate-pulse" style={{ height: h }} />
    </div>
  );
}
