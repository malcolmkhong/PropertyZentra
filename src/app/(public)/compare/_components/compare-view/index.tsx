"use client";

/** Compare view: selection state (URL ?ids= / localStorage), data fetching and page layout; composes picker, cards and table. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowLeftRight } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { splitList } from "@/lib/core/format";
import { COMPARE_KEY, MAX_COMPARE, sharedFacilities as sharedFacilityNames, type CompareItem, type RowDef } from "@/components/property/compare/compare-types";
import { buildCompareRows } from "@/components/property/compare/compare-rows";
import { CompareTable } from "@/components/property/compare/compare-table";
import { PropertyPicker } from "../property-picker";
import { CompareSummaryCards } from "./compare-summary-cards";
import { CompareSkeleton } from "./compare-skeleton";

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
      let initialSlugs: string[] = [];
      const urlIds = new URLSearchParams(window.location.search).get("ids");
      if (urlIds) {
        initialSlugs = splitList(urlIds).slice(0, MAX_COMPARE);
      }
      if (initialSlugs.length === 0) {
        try {
          const stored: unknown = JSON.parse(localStorage.getItem(COMPARE_KEY) || "[]");
          if (Array.isArray(stored)) {
            initialSlugs = stored.filter((slug): slug is string => typeof slug === "string").slice(0, MAX_COMPARE);
          }
        } catch {
          // corrupted storage — start fresh
        }
      }
      setSlugs(initialSlugs);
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
    const queryString = slugs.length > 0 ? `?ids=${encodeURIComponent(slugs.join(","))}` : "";
    window.history.replaceState(null, "", `/compare${queryString}`);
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
          const slugOrder = new Map(slugs.map((slug, index) => [slug, index]));
          const sorted = [...(data.items ?? [])].sort(
            (a, b) => (slugOrder.get(a.slug) ?? 99) - (slugOrder.get(b.slug) ?? 99)
          );
          setItems(sorted);
          // Prune slugs that no longer resolve (deleted/renamed listings).
          const foundSlugs = sorted.map((item) => item.slug);
          if (foundSlugs.length !== slugs.length) setSlugs(foundSlugs);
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
          toast.error(`Comparison is limited to ${MAX_COMPARE} properties`);
          return prev;
        }
        toast.success(`Added to compare (${prev.length + 1}/${MAX_COMPARE})`, { description: title });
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

  const allSale = (items ?? []).every((item) => item.listingType === "SALE");

  const sharedFacilities = useMemo(() => sharedFacilityNames(items ?? []), [items]);

  const rows: RowDef[] = useMemo(() => buildCompareRows(allSale), [allSale]);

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
            <CompareSummaryCards items={items} onRemove={removeSlug} />

            {/* Comparison table */}
            <CompareTable
              items={items}
              rows={rows}
              allSale={allSale}
              sharedFacilities={sharedFacilities}
              facilitiesOpen={facilitiesOpen}
              onToggleFacilities={() => setFacilitiesOpen((open) => !open)}
            />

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
