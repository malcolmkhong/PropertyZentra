/**
 * [INPUT]: depends on session state, saved-search API, UI primitives and the client analytics gateway
 * [OUTPUT]: exports SaveSearchButton and search URL helpers; saves searches and emits filter-count analytics only
 * [POS]: results-toolbar client island; visitors see login, members save searches, staff do not see it
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
"use client";

/**
 * "Save this search" on the results toolbar (review issue 4). A signed-in member names the search
 * (suggested from the filters, editable, ≤ 60 characters) and keeps "Notify me of new matches" on;
 * it is saved through POST /api/saved-searches (the stored form and duplicate rules are the
 * server's: src/lib/property/client/saved-search-params.ts). Without filters there is nothing worth saving: the
 * button is disabled with a hint. Visitors get "Log in to save this search" (back to this search
 * after signing in); agents and admins do not see it.
 */
import { useState } from "react";
import Link from "next/link";
import { useSession } from "@/lib/auth/client/use-session";
import { toast } from "sonner";
import { BookmarkPlus } from "lucide-react";
import { apiJson, ApiError } from "@/lib/core/api-client";
import { captureClientEvent } from "@/lib/analytics/client";
import { savedSearchParams, suggestSearchName } from "@/lib/property/client/saved-search-params";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormErrorBanner, FormField } from "@/components/admin/form-field";
import type { FilterValues } from "./filter-nav";

/** Longest name the dialog takes (the API allows 2–80; suggestions fit in 60). */
export const SEARCH_NAME_MAX = 60;
const SAVED_SEARCHES_PAGE = "/account/saved-searches";

/** This search's URL (filters, sort, view …) — where sign-in comes back to. */
export function currentSearchUrl(values: FilterValues): string {
  const query = new URLSearchParams(Object.entries(values).filter((entry): entry is [string, string] => Boolean(entry[1]))).toString();
  return query ? `/properties?${query}` : "/properties";
}

/** The sign-in link that returns to this search. */
export function loginToSaveHref(values: FilterValues): string {
  return `/login?callbackUrl=${encodeURIComponent(currentSearchUrl(values))}`;
}

/** A failed save as the member reads it: the server's own sentence for a duplicate or the limit. */
export function saveErrorText(error: unknown): string {
  if (error instanceof ApiError && error.message) return error.message;
  return "Could not save this search. Please try again.";
}

type Viewer = "member" | "visitor" | "staff" | "loading";

function useViewer(): Viewer {
  const { data, status } = useSession();
  if (status === "loading") return "loading";
  if (!data?.user) return "visitor";
  return data.user.role === "USER" ? "member" : "staff";
}

export function SaveSearchButton({ values, areaName }: { values: FilterValues; areaName?: string }) {
  const viewer = useViewer();
  const [open, setOpen] = useState(false);
  const filters = savedSearchParams(values);
  const hasFilters = Object.keys(filters).length > 0;
  const suggested = suggestSearchName(filters, { areaName }).slice(0, SEARCH_NAME_MAX);

  if (viewer === "staff" || viewer === "loading") return null;
  if (!hasFilters) {
    return (
      <Button type="button" variant="outline" size="sm" className="h-9" disabled title="Pick at least one filter to save this search" aria-describedby="save-search-hint">
        <BookmarkPlus className="h-4 w-4" aria-hidden /> Save this search
        <span id="save-search-hint" className="sr-only">Pick at least one filter to save this search</span>
      </Button>
    );
  }
  if (viewer === "visitor") {
    return (
      <Button asChild variant="outline" size="sm" className="h-9">
        <Link href={loginToSaveHref(values)}><BookmarkPlus className="h-4 w-4" aria-hidden /> Log in to save this search</Link>
      </Button>
    );
  }
  return (
    <>
      <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => setOpen(true)}>
        <BookmarkPlus className="h-4 w-4" aria-hidden /> Save this search
      </Button>
      {/* keyed by the search: a new search starts with its own suggested name */}
      {open && <SaveSearchDialog key={suggested} filters={filters} suggested={suggested} onClose={() => setOpen(false)} />}
    </>
  );
}

function SaveSearchDialog({ filters, suggested, onClose }: { filters: Record<string, string | number>; suggested: string; onClose: () => void }) {
  const [name, setName] = useState(suggested);
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const trimmed = name.trim();
    if (trimmed.length < 2) return setError("Give the search a name (at least 2 characters).");
    setBusy(true);
    setError(null);
    try {
      await apiJson("/api/saved-searches", { method: "POST", body: JSON.stringify({ name: trimmed, query: JSON.stringify(filters), alertsEnabled: notify }) });
      void captureClientEvent("search_saved", { alerts_enabled: notify, filter_count: Object.keys(filters).length, filter_keys: Object.keys(filters) });
      toast.success(notify ? "Saved — we'll notify you of new matches" : "Search saved", {
        action: { label: "Saved searches", onClick: () => (window.location.href = SAVED_SEARCHES_PAGE) },
      });
      onClose();
    } catch (failure) {
      setError(saveErrorText(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Save this search</DialogTitle>
          <DialogDescription>Find it again under <Link href={SAVED_SEARCHES_PAGE} className="font-medium text-bronze-dark hover:underline">Saved searches</Link>.</DialogDescription>
        </DialogHeader>
        <form className="flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <FormErrorBanner message={error} />
          <FormField label="Name" required hint={`${name.length}/${SEARCH_NAME_MAX}`}>
            <Input value={name} maxLength={SEARCH_NAME_MAX} disabled={busy} autoFocus onChange={(event) => setName(event.target.value)} aria-label="Search name" />
          </FormField>
          <div className="flex items-center gap-2">
            <Checkbox id="save-search-notify" checked={notify} disabled={busy} onCheckedChange={(checked) => setNotify(checked === true)} />
            <Label htmlFor="save-search-notify" className="text-sm font-normal">Notify me of new matches</Label>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy}>Save search</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
