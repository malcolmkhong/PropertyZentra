"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowLeftRight, Loader2, MapPin, X } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { formatRM, formatSqft, labelize, parseList, TENURE_LABELS } from "@/lib/format";
import { PropertyPicker, type PickerItem } from "./property-picker";

const COMPARE_KEY = "rumahiq:compare";
const MAX_COMPARE = 3;

type CompareItem = PickerItem & {
  id: string;
  address?: string;
  builtUp: number;
  bedrooms: number;
  bathrooms: number;
  carParks: number;
  tenure: string;
  furnish?: string | null;
  condition?: string | null;
  occupancy?: string | null;
  maintenanceFee?: number | null;
  propertyType: string;
  verification: string;
  images: string;
  facilities?: string | null;
  area?: { name: string; slug: string; state: string } | null;
  project?: { name: string; slug: string; floors: number | null } | null;
};

/** Standard amortisation — mirrored from the mortgage island (90% / 4.0% / 35y). */
function monthlyRepayment(price: number): number | null {
  const loan = price * 0.9;
  const r = 4.0 / 100 / 12;
  const n = 35 * 12;
  if (loan <= 0) return null;
  const f = Math.pow(1 + r, n);
  return (loan * r * f) / (f - 1);
}

function bestIndexes(values: (number | null)[], mode: "low" | "high"): Set<number> {
  const valid = values
    .map((v, i) => ({ v, i }))
    .filter((x): x is { v: number; i: number } => x.v != null && Number.isFinite(x.v));
  if (valid.length < 2) return new Set();
  const best =
    mode === "low"
      ? Math.min(...valid.map((x) => x.v))
      : Math.max(...valid.map((x) => x.v));
  return new Set(valid.filter((x) => x.v === best).map((x) => x.i));
}

type RowDef = {
  label: string;
  value: (p: CompareItem) => number | null;
  render: (p: CompareItem) => React.ReactNode;
  best?: "low" | "high";
  bestOnlyIfAllSale?: boolean;
};

export function CompareView() {
  const [ready, setReady] = useState(false);
  const [slugs, setSlugs] = useState<string[]>([]);
  const [items, setItems] = useState<CompareItem[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [facilitiesOpen, setFacilitiesOpen] = useState(false);

  // 1. Boot: URL ?ids= takes precedence, then localStorage.
  useEffect(() => {
    const boot = setTimeout(() => {
    let next: string[] = [];
    const urlIds = new URLSearchParams(window.location.search).get("ids");
    if (urlIds) {
      next = urlIds.split(",").map((s) => s.trim()).filter(Boolean).slice(0, MAX_COMPARE);
    }
    if (next.length === 0) {
      try {
        const ls = JSON.parse(localStorage.getItem(COMPARE_KEY) || "[]");
        if (Array.isArray(ls)) next = ls.filter((x): x is string => typeof x === "string").slice(0, MAX_COMPARE);
      } catch {
        // corrupted storage — start fresh
      }
    }
    setSlugs(next);
    setReady(true);
    }, 0);
    return () => clearTimeout(boot);
  }, []);

  // 2. Persist selection + reflect shareable URL.
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(COMPARE_KEY, JSON.stringify(slugs));
    } catch {
      // ignore storage errors
    }
    const qs = slugs.length > 0 ? `?ids=${encodeURIComponent(slugs.join(","))}` : "";
    window.history.replaceState(null, "", `/compare${qs}`);
  }, [slugs, ready]);

  // 3. Fetch comparison data whenever the selection changes.
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    const kickoff = setTimeout(() => {
      if (slugs.length === 0) {
        setItems([]);
        setError(null);
        return;
      }
      setLoading(true);
      setError(null);
      fetch(`/api/properties?slugs=${encodeURIComponent(slugs.join(","))}`, { signal: controller.signal })
        .then(async (res) => {
          if (!res.ok) throw new Error("fetch failed");
          const data = (await res.json()) as { items?: CompareItem[] };
          const order = new Map(slugs.map((s, i) => [s, i]));
          const sorted = [...(data.items ?? [])].sort(
            (a, b) => (order.get(a.slug) ?? 99) - (order.get(b.slug) ?? 99)
          );
          setItems(sorted);
          // Prune slugs that no longer resolve (deleted/renamed listings).
          const found = sorted.map((p) => p.slug);
          if (found.length !== slugs.length) setSlugs(found);
        })
        .catch((err: unknown) => {
          if (err instanceof Error && err.name === "AbortError") return;
          setError("Could not load properties for comparison. Please try again.");
          setItems(null);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 0);
    return () => {
      clearTimeout(kickoff);
      controller.abort();
    };
  }, [slugs, ready]);

  const addSlug = useCallback(
    (slug: string, title: string) => {
      setSlugs((prev) => {
        if (prev.includes(slug)) {
          toast.info("Already in comparison");
          return prev;
        }
        if (prev.length >= MAX_COMPARE) {
          toast.error("Comparison is limited to 3 properties");
          return prev;
        }
        toast.success(`Added to compare (${prev.length + 1}/3)`, { description: title });
        return [...prev, slug];
      });
    },
    []
  );

  const removeSlug = useCallback((slug: string) => {
    setSlugs((prev) => prev.filter((s) => s !== slug));
  }, []);

  const clearAll = useCallback(() => {
    setSlugs([]);
    toast.success("Comparison cleared");
  }, []);

  const retry = useCallback(() => {
    setSlugs((prev) => [...prev]); // re-trigger the fetch effect
  }, []);

  const allSale = (items ?? []).every((p) => p.listingType === "SALE");

  const sharedFacilities = useMemo(() => {
    const lists = (items ?? []).map((p) => parseList<string>(p.facilities));
    if (lists.length === 0) return [];
    return lists[0].filter((f) => lists.every((l) => l.includes(f)));
  }, [items]);

  const rows: RowDef[] = useMemo(() => {
    const psfOf = (p: CompareItem) => (p.builtUp > 0 ? Math.round(p.price / p.builtUp) : null);
    return [
      {
        label: "Asking price",
        value: (p) => (allSale ? p.price : null),
        render: (p) => `${formatRM(p.price)}${p.listingType === "RENT" ? " /mo" : ""}`,
        best: "low",
        bestOnlyIfAllSale: true,
      },
      {
        label: "Price psf",
        value: (p) => (allSale ? psfOf(p) : null),
        render: (p) => (psfOf(p) != null ? `${formatRM(psfOf(p))}/sqft` : "—"),
        best: "low",
        bestOnlyIfAllSale: true,
      },
      {
        label: "Built-up",
        value: (p) => p.builtUp,
        render: (p) => formatSqft(p.builtUp),
        best: "high",
      },
      {
        label: "Bedrooms",
        value: (p) => p.bedrooms,
        render: (p) => p.bedrooms,
        best: "high",
      },
      {
        label: "Bathrooms",
        value: (p) => p.bathrooms,
        render: (p) => p.bathrooms,
        best: "high",
      },
      {
        label: "Car parks",
        value: (p) => p.carParks,
        render: (p) => p.carParks,
        best: "high",
      },
      {
        label: "Tenure",
        value: () => null,
        render: (p) => TENURE_LABELS[p.tenure] ?? labelize(p.tenure),
      },
      {
        label: "Furnishing",
        value: () => null,
        render: (p) => (p.furnish ? labelize(p.furnish) : "—"),
      },
      {
        label: "Condition",
        value: () => null,
        render: (p) => (p.condition ? labelize(p.condition) : "—"),
      },
      {
        label: "Maintenance fee",
        value: (p) => p.maintenanceFee ?? null,
        render: (p) => (p.maintenanceFee ? `${formatRM(p.maintenanceFee)}/mo` : "—"),
        best: "low",
      },
      {
        label: "Property type",
        value: () => null,
        render: (p) => labelize(p.propertyType),
      },
      {
        label: "Area",
        value: () => null,
        render: (p) =>
          p.area ? (
            <Link href={`/areas/${p.area.slug}`} className="font-medium text-bronze-dark hover:underline">
              {p.area.name}
            </Link>
          ) : (
            "—"
          ),
      },
      {
        label: "Project",
        value: () => null,
        render: (p) =>
          p.project ? (
            <Link href={`/projects/${p.project.slug}`} className="font-medium text-bronze-dark hover:underline">
              {p.project.name}
            </Link>
          ) : (
            "—"
          ),
      },
      {
        label: "Est. monthly repayment",
        value: (p) => (allSale ? monthlyRepayment(p.price) : null),
        render: (p) => {
          if (p.listingType !== "SALE") return "—";
          const m = monthlyRepayment(p.price);
          return m != null ? `${formatRM(m)}/mo` : "—";
        },
        best: "low",
        bestOnlyIfAllSale: true,
      },
    ];
  }, [allSale]);

  const psfOf = (p: CompareItem) => (p.builtUp > 0 ? Math.round(p.price / p.builtUp) : null);

  return (
    <>
      <PageHeader
        title="Compare Properties"
        description="Put up to three subsale listings side by side — price, size, tenure and estimated repayments. Best value per row is highlighted."
        crumbs={[{ label: "Compare" }]}
        actions={
          slugs.length > 0 ? (
            <Button variant="outline" onClick={clearAll}>
              Clear all
            </Button>
          ) : undefined
        }
      />

      <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 lg:px-8">
        <section aria-labelledby="add-properties">
          <h2 id="add-properties" className="mb-3 text-lg font-semibold tracking-tight sm:text-xl">
            Add properties ({slugs.length}/{MAX_COMPARE})
          </h2>
          <PropertyPicker selected={slugs} max={MAX_COMPARE} onAdd={addSlug} />
        </section>

        {!ready || loading ? (
          <CompareSkeleton />
        ) : error ? (
          <div className="rounded-lg border border-destructive/40 bg-card p-6 text-center">
            <p className="text-sm text-foreground">{error}</p>
            <Button variant="outline" className="mt-4" onClick={retry}>
              Try again
            </Button>
          </div>
        ) : !items || items.length === 0 ? (
          <EmptyState
            icon={ArrowLeftRight}
            title="Nothing to compare yet"
            description="Use the compare button on any listing card, or search above and add up to three properties to see them side by side."
          />
        ) : (
          <>
            {/* Summary cards */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((p) => {
                const img = parseList<string>(p.images)[0];
                return (
                  <div key={p.id} className="overflow-hidden rounded-lg border bg-card shadow-sm">
                    <div className="relative aspect-[16/9] bg-muted">
                      {img ? (
                        <Image src={img} alt={p.title} fill sizes="(max-width: 640px) 100vw, 33vw" className="object-cover" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-sm text-muted-foreground">No image</div>
                      )}
                      <button
                        type="button"
                        aria-label={`Remove ${p.title} from comparison`}
                        onClick={() => removeSlug(p.slug)}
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
                        {psfOf(p) != null ? `${formatRM(psfOf(p))}/sqft · ` : ""}
                        {formatSqft(p.builtUp)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Comparison table */}
            <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
              <Table className="min-w-[720px]">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-44 min-w-44">Feature</TableHead>
                    {items.map((p) => (
                      <TableHead key={p.id} className="min-w-[190px]">
                        <Link href={`/property/${p.slug}`} className="line-clamp-2 text-sm font-medium text-foreground hover:text-bronze-dark">
                          {p.title}
                        </Link>
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => {
                    const best = row.best && !(row.bestOnlyIfAllSale && !allSale)
                      ? bestIndexes(items.map(row.value), row.best)
                      : new Set<number>();
                    return (
                      <TableRow key={row.label} className="hover:bg-transparent">
                        <TableCell className="align-top text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          {row.label}
                        </TableCell>
                        {items.map((p, i) => (
                          <TableCell
                            key={p.id}
                            className={cn("align-top text-sm text-foreground", best.has(i) && "bg-bronze-50")}
                          >
                            {row.render(p)}
                            {best.has(i) && (
                              <span className="ml-2 inline-block rounded-full bg-bronze-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-bronze-dark">
                                Best
                              </span>
                            )}
                          </TableCell>
                        ))}
                      </TableRow>
                    );
                  })}

                  {/* Facilities row */}
                  <TableRow className="hover:bg-transparent">
                    <TableCell className="align-top text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Facilities
                    </TableCell>
                    <TableCell
                      colSpan={items.length}
                      className="align-top text-sm text-foreground"
                    >
                      <button
                        type="button"
                        onClick={() => setFacilitiesOpen((o) => !o)}
                        aria-expanded={facilitiesOpen}
                        className="inline-flex items-center gap-1.5 font-medium text-bronze-dark hover:underline"
                      >
                        {sharedFacilities.length > 0
                          ? `${sharedFacilities.length} shared ${sharedFacilities.length === 1 ? "facility" : "facilities"}`
                          : "No shared facilities"}
                        <span className="text-xs text-muted-foreground">{facilitiesOpen ? "hide" : "show list"}</span>
                      </button>
                      {facilitiesOpen && (
                        <ul className="mt-2.5 flex flex-wrap gap-1.5">
                          {sharedFacilities.map((f) => (
                            <li key={f} className="rounded-full border bg-background px-2.5 py-1 text-xs text-foreground/90">
                              {f}
                            </li>
                          ))}
                          {sharedFacilities.length === 0 && (
                            <li className="text-xs text-muted-foreground">
                              None of the selected properties share identical facility names.
                            </li>
                          )}
                        </ul>
                      )}
                    </TableCell>
                  </TableRow>

                  {/* Verification row */}
                  <TableRow className="hover:bg-transparent">
                    <TableCell className="align-top text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Verification
                    </TableCell>
                    {items.map((p) => (
                      <TableCell key={p.id} className={cn("align-top text-sm", p.verification === "VERIFIED" && "bg-bronze-50")}>
                        {p.verification === "VERIFIED" ? (
                          <Badge className="bg-bronze text-white hover:bg-bronze">Verified</Badge>
                        ) : p.verification === "AGENT_SUBMITTED" ? (
                          <Badge variant="outline" className="text-muted-foreground">Agent-submitted</Badge>
                        ) : (
                          <Badge variant="outline" className="text-muted-foreground">Unverified</Badge>
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableBody>
              </Table>
            </div>

            <p className="text-xs text-muted-foreground">
              Estimated repayment assumes 90% financing, 4.0% p.a. over 35 years (indicative only). Prices and
              availability change — confirm details with the listing agent.
            </p>
          </>
        )}
      </div>
    </>
  );
}

function CompareSkeleton() {
  return (
    <div className="space-y-8" aria-hidden>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="overflow-hidden rounded-lg border bg-card">
            <Skeleton className="aspect-[16/9] rounded-none" />
            <div className="space-y-2.5 p-4">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-5 w-1/3" />
            </div>
          </div>
        ))}
      </div>
      <div className="rounded-lg border bg-card p-4">
        <div className="flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden />
          <Skeleton className="h-4 w-48" />
        </div>
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="mt-3 h-9 w-full" />
        ))}
      </div>
    </div>
  );
}
