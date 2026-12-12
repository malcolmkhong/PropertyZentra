"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/core/utils";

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

  const hrefFor = (targetPage: number) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
    if (targetPage > 1) query.set("page", String(targetPage));
    const queryString = query.toString();
    return queryString ? `${basePath}?${queryString}` : basePath;
  };

  // windowed page numbers: first, last, and the pages next to the current one
  const pages: number[] = [];
  const neighbourCount = 1;
  for (let pageNumber = Math.max(1, page - neighbourCount); pageNumber <= Math.min(totalPages, page + neighbourCount); pageNumber++) pages.push(pageNumber);
  if (!pages.includes(1)) pages.unshift(1);
  if (!pages.includes(totalPages)) pages.push(totalPages);
  const withDots: (number | "…")[] = [];
  let previousPage = 0;
  for (const pageNumber of pages) {
    if (previousPage && pageNumber - previousPage > 1) withDots.push("…");
    withDots.push(pageNumber);
    previousPage = pageNumber;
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
        {withDots.map((entry, index) =>
          entry === "…" ? (
            <span key={`dots-${index}`} className="px-1 text-muted-foreground">…</span>
          ) : entry === page ? (
            <span key={entry} aria-current="page" className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-charcoal text-sm font-medium text-white">{entry}</span>
          ) : (
            <Link key={entry} href={hrefFor(entry)} className="hidden h-8 w-8 items-center justify-center rounded-md border bg-card text-sm font-medium hover:bg-muted sm:inline-flex">{entry}</Link>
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
    const query = new URLSearchParams();
    for (const [key, paramValue] of Object.entries(params)) if (paramValue && key !== "pageSize" && key !== "page") query.set(key, paramValue);
    query.set("pageSize", size);
    router.push(`${basePath}?${query.toString()}`);
  };
  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <span>Per page</span>
      <Select value={String(value)} onValueChange={navigate}>
        <SelectTrigger className="h-8 w-[72px]" aria-label="Results per page">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option} value={String(option)}>{option}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
