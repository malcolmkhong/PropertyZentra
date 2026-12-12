"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatDate, formatRM, labelize, TENURE_LABELS } from "@/lib/core/format";
import { apiErrorMessage, apiJson } from "@/lib/core/api-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Play, Search, Trash2 } from "lucide-react";
import { cn } from "@/lib/core/utils";
import { savedSearchParams, searchHref, type SavedSearchParams } from "@/lib/property/client/saved-search-params";

type SavedSearch = {
  id: string;
  name: string;
  query: string;
  alertsEnabled: boolean;
  createdAt: string;
};

const AREA_LABELS: Record<string, string> = {
  "mont-kiara": "Mont Kiara",
  "klcc": "KLCC",
  "old-klang-road": "Old Klang Road",
};

function slugToLabel(slug: string): string {
  return AREA_LABELS[slug] || slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Human-readable chips for a saved search, from its stored form (savedSearchParams: numbers as
 * numbers, older names such as `carParks` read as `parking`).
 */
export function describeSearch(filters: Record<string, unknown>): string[] {
  const chips: string[] = [];
  if (typeof filters.q === "string" && filters.q.trim()) chips.push(`Keyword: "${filters.q.trim()}"`);
  if (typeof filters.area === "string" && filters.area) chips.push(`Area: ${slugToLabel(filters.area)}`);
  if (typeof filters.state === "string" && filters.state) chips.push(`State: ${filters.state}`);
  if (filters.listingType === "RENT") chips.push("For rent");
  else if (filters.listingType === "SALE") chips.push("For sale");
  if (typeof filters.type === "string" && filters.type) chips.push(labelize(filters.type));
  if (typeof filters.tenure === "string" && filters.tenure) chips.push(TENURE_LABELS[filters.tenure] ?? slugToLabel(filters.tenure.toLowerCase()));
  if (typeof filters.minPrice === "number" && filters.minPrice > 0) chips.push(`Min ${formatRM(filters.minPrice, { compact: true })}`);
  if (typeof filters.maxPrice === "number" && filters.maxPrice > 0) chips.push(`Max ${formatRM(filters.maxPrice, { compact: true })}`);
  const beds = Number(filters.beds);
  if (Number.isFinite(beds) && beds > 0) chips.push(`${beds}+ beds`);
  const baths = Number(filters.baths);
  if (Number.isFinite(baths) && baths > 0) chips.push(`${baths}+ baths`);
  const parking = Number(filters.parking);
  if (Number.isFinite(parking) && parking > 0) chips.push(`${parking}+ car parks`);
  return chips;
}

/** A stored query (JSON text, new or older form) as the stored-form params; {} when unreadable. */
export function storedFilters(query: string): SavedSearchParams {
  try {
    const stored = JSON.parse(query);
    return stored && typeof stored === "object" && !Array.isArray(stored) ? savedSearchParams(stored as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function SavedSearchRow({ id, name, query, alertsEnabled, createdAt }: SavedSearch) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(alertsEnabled);
  const [toggling, setToggling] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // every filter of the search (parking, furnishing …), older rows' names included
  const filters = useMemo(() => storedFilters(query), [query]);
  const chips = useMemo(() => describeSearch(filters), [filters]);
  const runHref = useMemo(() => searchHref(filters), [filters]);

  const toggleAlerts = async (next: boolean) => {
    setEnabled(next); // optimistic
    setToggling(true);
    try {
      await apiJson(
        "/api/saved-searches",
        { method: "PATCH", body: JSON.stringify({ id, alertsEnabled: next }) },
        "Could not update alert preference."
      );
      toast.success(next ? "Email alerts enabled" : "Email alerts turned off", { description: name });
      router.refresh();
    } catch (error) {
      setEnabled(!next);
      toast.error(apiErrorMessage(error, "Network error — please try again."));
    } finally {
      setToggling(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await apiJson(`/api/saved-searches?id=${encodeURIComponent(id)}`, { method: "DELETE" }, "Could not delete this search.");
      setDeleted(true);
      toast.success("Saved search deleted", { description: name });
      router.refresh();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Network error — please try again."));
    } finally {
      setDeleting(false);
      setConfirmOpen(false);
    }
  };

  return (
    <div
      className={cn(
        "rounded-lg border bg-card p-4 shadow-sm transition-colors sm:p-5",
        deleted && "hidden"
      )}
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 shrink-0 text-bronze" />
            <h3 className="truncate text-sm font-semibold">{name}</h3>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {chips.length > 0 ? (
              chips.map((chip) => (
                <Badge key={chip} variant="outline" className="bg-muted/60 font-normal text-muted-foreground">
                  {chip}
                </Badge>
              ))
            ) : (
              <span className="text-xs italic text-muted-foreground">No filters — shows all listings</span>
            )}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Saved {formatDate(createdAt)}</p>
        </div>

        <div className="flex flex-col items-start gap-3 lg:items-end">
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm" className="min-h-11 lg:min-h-9">
              <Link href={runHref}>
                <Play className="mr-1.5 h-3.5 w-3.5" /> Run search
              </Link>
            </Button>

            <ConfirmDialog
              open={confirmOpen}
              onOpenChange={setConfirmOpen}
              trigger={
                <Button variant="ghost" size="sm" className="min-h-11 text-destructive hover:bg-destructive/5 hover:text-destructive lg:min-h-9">
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Delete
                </Button>
              }
              title="Delete this saved search?"
              description={
                <>
                  &ldquo;{name}&rdquo; will be removed permanently. Any alerts tied to it will stop immediately.
                </>
              }
              pending={deleting}
              pendingLabel="Deleting..."
              onConfirm={handleDelete}
            />
          </div>

          <div className="flex items-center gap-2.5">
            <Label htmlFor={`alerts-${id}`} className="text-xs text-muted-foreground">
              Email alerts for new matches
            </Label>
            <Switch
              id={`alerts-${id}`}
              checked={enabled}
              disabled={toggling}
              onCheckedChange={toggleAlerts}
              aria-label={`Toggle email alerts for ${name}`}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
