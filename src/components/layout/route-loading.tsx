/**
 * [INPUT]: no external dependencies beyond Tailwind utility classes
 * [OUTPUT]: exports RouteLoading, a shared route-level Suspense fallback
 * [POS]: shared layout placeholder used by route-group loading.tsx files so navigation renders immediately while server work streams
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
export function RouteLoading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8" role="status" aria-label={label}>
      <div className="h-8 w-56 animate-pulse rounded-md bg-muted" />
      <div className="mt-3 h-4 w-96 max-w-full animate-pulse rounded-md bg-muted/70" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="overflow-hidden rounded-lg border bg-card">
            <div className="aspect-[16/10] animate-pulse bg-muted" />
            <div className="space-y-2 p-4">
              <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
              <div className="h-3 w-1/2 animate-pulse rounded bg-muted/70" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
