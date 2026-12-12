import { Skeleton } from "@/components/ui/skeleton";

export default function ProjectDetailLoading() {
  return (
    <>
      <div className="mx-auto w-full max-w-7xl px-4 pt-5 lg:px-8">
        <Skeleton className="h-4 w-56" />
      </div>
      <Skeleton className="mt-4 h-56 w-full rounded-none sm:h-64" />
      <div className="mx-auto w-full max-w-7xl space-y-10 px-4 py-8 lg:px-8">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 10 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-lg" />
          ))}
        </div>
        <div>
          <Skeleton className="h-6 w-52" />
          <Skeleton className="mt-4 h-[420px] w-full rounded-lg" />
        </div>
        <div>
          <Skeleton className="h-6 w-40" />
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="aspect-[16/10] rounded-lg" />
            ))}
          </div>
        </div>
        <div>
          <Skeleton className="h-6 w-48" />
          <Skeleton className="mt-4 h-[380px] w-full rounded-lg" />
        </div>
      </div>
    </>
  );
}
