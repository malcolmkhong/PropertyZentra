"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatDate, formatRM } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Loader2, Play, Search, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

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

/** Human-readable chips for a saved search query object. */
function describeSearch(q: Record<string, unknown>): string[] {
  const chips: string[] = [];
  if (typeof q.q === "string" && q.q.trim()) chips.push(`Keyword: "${q.q.trim()}"`);
  if (typeof q.area === "string" && q.area) chips.push(`Area: ${slugToLabel(q.area)}`);
  if (typeof q.state === "string" && q.state) chips.push(`State: ${q.state}`);
  if (q.listingType === "RENT") chips.push("For rent");
  else if (q.listingType === "SALE") chips.push("For sale");
  if (typeof q.type === "string" && q.type) chips.push(q.type.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()));
  if (typeof q.tenure === "string" && q.tenure) chips.push(q.tenure === "FREEHOLD" ? "Freehold" : q.tenure === "LEASEHOLD" ? "Leasehold" : slugToLabel(q.tenure.toLowerCase()));
  if (typeof q.minPrice === "number" && q.minPrice > 0) chips.push(`Min ${formatRM(q.minPrice, { compact: true })}`);
  if (typeof q.maxPrice === "number" && q.maxPrice > 0) chips.push(`Max ${formatRM(q.maxPrice, { compact: true })}`);
  const beds = Number(q.beds);
  if (Number.isFinite(beds) && beds > 0) chips.push(`${beds}+ beds`);
  const baths = Number(q.baths);
  if (Number.isFinite(baths) && baths > 0) chips.push(`${baths}+ baths`);
  const cp = Number(q.carParks);
  if (Number.isFinite(cp) && cp > 0) chips.push(`${cp}+ car parks`);
  return chips;
}

/** Rebuild a /properties query string from the stored JSON params. */
function buildSearchHref(q: Record<string, unknown>): string {
  const keys = ["q", "area", "state", "type", "tenure", "listingType", "minPrice", "maxPrice", "beds", "baths", "carParks"];
  const sp = new URLSearchParams();
  for (const k of keys) {
    const v = q[k];
    if (v === undefined || v === null || v === "") continue;
    sp.set(k, String(v));
  }
  const qs = sp.toString();
  return qs ? `/properties?${qs}` : "/properties";
}

export function SavedSearchRow({ id, name, query, alertsEnabled, createdAt }: SavedSearch) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(alertsEnabled);
  const [toggling, setToggling] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const parsed = useMemo<Record<string, unknown>>(() => {
    try {
      const v = JSON.parse(query);
      return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }, [query]);

  const chips = useMemo(() => describeSearch(parsed), [parsed]);
  const searchHref = useMemo(() => buildSearchHref(parsed), [parsed]);

  const toggleAlerts = async (next: boolean) => {
    setEnabled(next); // optimistic
    setToggling(true);
    try {
      const res = await fetch("/api/saved-searches", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, alertsEnabled: next }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setEnabled(!next);
        toast.error(data?.error || "Could not update alert preference.");
        return;
      }
      toast.success(next ? "Email alerts enabled" : "Email alerts turned off", { description: name });
      router.refresh();
    } catch {
      setEnabled(!next);
      toast.error("Network error — please try again.");
    } finally {
      setToggling(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const res = await fetch(`/api/saved-searches?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        toast.error(data?.error || "Could not delete this search.");
        return;
      }
      setDeleted(true);
      toast.success("Saved search deleted", { description: name });
      router.refresh();
    } catch {
      toast.error("Network error — please try again.");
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
              chips.map((c) => (
                <Badge key={c} variant="outline" className="bg-muted/60 font-normal text-muted-foreground">
                  {c}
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
              <Link href={searchHref}>
                <Play className="mr-1.5 h-3.5 w-3.5" /> Run search
              </Link>
            </Button>

            <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
              <AlertDialogTrigger asChild>
                <Button variant="ghost" size="sm" className="min-h-11 text-destructive hover:bg-destructive/5 hover:text-destructive lg:min-h-9">
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Delete
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete this saved search?</AlertDialogTitle>
                  <AlertDialogDescription>
                    &ldquo;{name}&rdquo; will be removed permanently. Any alerts tied to it will stop immediately.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={(e) => {
                      e.preventDefault();
                      handleDelete();
                    }}
                    disabled={deleting}
                    className="bg-destructive text-white hover:bg-destructive/90"
                  >
                    {deleting ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Deleting...
                      </>
                    ) : (
                      "Delete"
                    )}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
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
