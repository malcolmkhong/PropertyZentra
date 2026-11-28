"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

/**
 * URL-preserving pagination. Pass current search params; this component links to
 * basePath?...&page=N
 */
export function Pagination({
  page,
  totalPages,
  basePath,
  params = {},
  className,
}: {
  page: number;
  totalPages: number;
  basePath: string;
  params?: Record<string, string | undefined>;
  className?: string;
}) {
  if (totalPages <= 1) return null;

  const hrefFor = (p: number) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
    if (p > 1) qs.set("page", String(p));
    const s = qs.toString();
    return s ? `${basePath}?${s}` : basePath;
  };

  // windowed page numbers
  const pages: number[] = [];
  const window = 1;
  for (let p = Math.max(1, page - window); p <= Math.min(totalPages, page + window); p++) pages.push(p);
  if (!pages.includes(1)) pages.unshift(1);
  if (!pages.includes(totalPages)) pages.push(totalPages);
  const withDots: (number | "…")[] = [];
  let prev = 0;
  for (const p of pages) {
    if (prev && p - prev > 1) withDots.push("…");
    withDots.push(p);
    prev = p;
  }

  return (
    <nav aria-label="Pagination" className={cn("flex items-center justify-between gap-3", className)}>
      <p className="text-sm text-muted-foreground">
        Page <span className="font-medium text-foreground">{page}</span> of {totalPages}
      </p>
      <div className="flex items-center gap-1.5">
        <Link
          href={hrefFor(Math.max(1, page - 1))}
          aria-disabled={page === 1}
          className={cn(
            "inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-sm font-medium",
            page === 1 ? "pointer-events-none opacity-40" : "bg-card hover:bg-muted"
          )}
        >
          <ChevronLeft className="h-4 w-4" /> Prev
        </Link>
        {withDots.map((p, i) =>
          p === "…" ? (
            <span key={`dots-${i}`} className="px-1 text-muted-foreground">…</span>
          ) : p === page ? (
            <span key={p} aria-current="page" className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-charcoal text-sm font-medium text-white">{p}</span>
          ) : (
            <Link key={p} href={hrefFor(p)} className="hidden h-8 w-8 items-center justify-center rounded-md border bg-card text-sm font-medium hover:bg-muted sm:inline-flex">{p}</Link>
          )
        )}
        <Link
          href={hrefFor(Math.min(totalPages, page + 1))}
          aria-disabled={page === totalPages}
          className={cn(
            "inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-sm font-medium",
            page === totalPages ? "pointer-events-none opacity-40" : "bg-card hover:bg-muted"
          )}
        >
          Next <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
    </nav>
  );
}

export function PageSizeSelect({
  value,
  options = [12, 24, 48],
  basePath,
  params = {},
}: {
  value: number;
  options?: number[];
  basePath: string;
  params?: Record<string, string | undefined>;
}) {
  const router = useRouter();
  const navigate = (size: string) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v && k !== "pageSize" && k !== "page") qs.set(k, v);
    qs.set("pageSize", size);
    router.push(`${basePath}?${qs.toString()}`);
  };
  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <span>Per page</span>
      <Select value={String(value)} onValueChange={navigate}>
        <SelectTrigger className="h-8 w-[72px]" aria-label="Results per page">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o} value={String(o)}>{o}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
