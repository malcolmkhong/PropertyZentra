"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatPsfShort, parseList } from "@/lib/format";

const PAGE_SIZE = 20;

export type AreaListItem = {
  id: string;
  slug: string;
  name: string;
  state: string;
  city: string;
  district: string | null;
  postcode: string | null;
  description: string;
  latitude: number;
  longitude: number;
  image: string | null;
  medianPrice: number | null;
  medianPsf: number | null;
  avgRentPsf: number | null;
  rentalYield: number | null;
  yoyGrowth: number | null;
  volume12m: number | null;
  transit: string | null;
  education: string | null;
  shopping: string | null;
  healthcare: string | null;
  groceries: string | null;
  parks: string | null;
  listingsCount: number;
};

type ApiArea = AreaListItem & { _count?: { properties: number } };

function mapItem(it: ApiArea): AreaListItem {
  const { _count, ...rest } = it;
  return { ...rest, listingsCount: it.listingsCount ?? _count?.properties ?? 0 };
}

type SimpleAmenity = { name: string; distanceKm: number | null };
type TransitAmenity = { type?: string; name: string; distanceKm: number | null };

function autoSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function toSimpleText(json: string | null): string {
  return parseList<SimpleAmenity>(json)
    .map((a) => (a.distanceKm != null ? `${a.name} | ${a.distanceKm}` : a.name))
    .join("\n");
}
function toTransitText(json: string | null): string {
  return parseList<TransitAmenity>(json)
    .map((a) => `${a.type ?? ""} | ${a.name} | ${a.distanceKm ?? ""}`)
    .join("\n");
}
function parseSimpleLines(text: string): SimpleAmenity[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split("|").map((p) => p.trim());
      const km = parts[1] ? parseFloat(parts[1]) : NaN;
      return { name: parts[0] ?? "", distanceKm: Number.isFinite(km) ? km : null };
    })
    .filter((i) => i.name !== "");
}
function parseTransitLines(text: string): TransitAmenity[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split("|").map((p) => p.trim());
      const km = parts[2] ? parseFloat(parts[2]) : NaN;
      return { type: parts[0] ?? "", name: parts[1] ?? "", distanceKm: Number.isFinite(km) ? km : null };
    })
    .filter((i) => i.name !== "");
}

function toNum(v: string): number | null {
  if (v.trim() === "") return null;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
}
function toIntOrNull(v: string): number | null {
  const n = toNum(v);
  return n === null ? null : Math.round(n);
}

type FormState = {
  name: string;
  slug: string;
  state: string;
  city: string;
  district: string;
  postcode: string;
  description: string;
  latitude: string;
  longitude: string;
  medianPrice: string;
  medianPsf: string;
  avgRentPsf: string;
  rentalYield: string;
  yoyGrowth: string;
  volume12m: string;
  image: string;
  transit: string;
  education: string;
  shopping: string;
  healthcare: string;
  groceries: string;
  parks: string;
};

const EMPTY_FORM: FormState = {
  name: "",
  slug: "",
  state: "",
  city: "",
  district: "",
  postcode: "",
  description: "",
  latitude: "",
  longitude: "",
  medianPrice: "",
  medianPsf: "",
  avgRentPsf: "",
  rentalYield: "",
  yoyGrowth: "",
  volume12m: "",
  image: "",
  transit: "",
  education: "",
  shopping: "",
  healthcare: "",
  groceries: "",
  parks: "",
};

function Field({ label, required, hint, children }: { label: string; required?: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs">
        {label}
        {required && <span className="text-destructive"> *</span>}
      </Label>
      {children}
      {hint && <p className="text-[11px] leading-snug text-muted-foreground">{hint}</p>}
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <p className="text-[11px] font-semibold uppercase tracking-wider text-bronze-dark">{children}</p>;
}

export function AreasManager({
  initialItems,
  initialTotal,
  states,
}: {
  initialItems: AreaListItem[];
  initialTotal: number;
  states: string[];
}) {
  const [items, setItems] = useState<AreaListItem[]>(initialItems);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [stateFilter, setStateFilter] = useState("ALL");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<AreaListItem | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<AreaListItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const fetchItems = useCallback(
    async (p: number) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ page: String(p), pageSize: String(PAGE_SIZE) });
        if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
        if (stateFilter !== "ALL") params.set("state", stateFilter);
        const res = await fetch(`/api/admin/areas?${params.toString()}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load areas");
        setItems((json.items as ApiArea[]).map(mapItem));
        setTotal(json.total as number);
        setPage(json.page as number);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to load areas");
      } finally {
        setLoading(false);
      }
    },
    [debouncedQ, stateFilter]
  );

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 350);
    return () => clearTimeout(t);
  }, [q]);

  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    void fetchItems(1);
  }, [fetchItems]);

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  /** Auto-suggest the slug from the name until the slug is edited manually. */
  const handleNameChange = (value: string) => {
    setForm((f) => {
      const prevAuto = autoSlug(f.name);
      const nextAuto = autoSlug(value);
      const slug = f.slug === "" || f.slug === prevAuto ? nextAuto : f.slug;
      return { ...f, name: value, slug };
    });
  };

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (row: AreaListItem) => {
    setEditing(row);
    setForm({
      name: row.name,
      slug: row.slug,
      state: row.state,
      city: row.city,
      district: row.district ?? "",
      postcode: row.postcode ?? "",
      description: row.description,
      latitude: String(row.latitude),
      longitude: String(row.longitude),
      medianPrice: row.medianPrice != null ? String(row.medianPrice) : "",
      medianPsf: row.medianPsf != null ? String(row.medianPsf) : "",
      avgRentPsf: row.avgRentPsf != null ? String(row.avgRentPsf) : "",
      rentalYield: row.rentalYield != null ? String(row.rentalYield) : "",
      yoyGrowth: row.yoyGrowth != null ? String(row.yoyGrowth) : "",
      volume12m: row.volume12m != null ? String(row.volume12m) : "",
      image: row.image ?? "",
      transit: toTransitText(row.transit),
      education: toSimpleText(row.education),
      shopping: toSimpleText(row.shopping),
      healthcare: toSimpleText(row.healthcare),
      groceries: toSimpleText(row.groceries),
      parks: toSimpleText(row.parks),
    });
    setFormError(null);
    setDialogOpen(true);
  };

  const submit = async () => {
    const missing: string[] = [];
    if (!form.name.trim()) missing.push("Name");
    if (!form.slug.trim()) missing.push("Slug");
    if (!form.state.trim()) missing.push("State");
    if (!form.city.trim()) missing.push("City");
    if (!form.description.trim()) missing.push("Description");
    if (toNum(form.latitude) === null) missing.push("Latitude");
    if (toNum(form.longitude) === null) missing.push("Longitude");
    if (missing.length > 0) {
      setFormError(`Please fill in the required fields: ${missing.join(", ")}`);
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const body = {
        name: form.name.trim(),
        slug: form.slug.trim(),
        state: form.state.trim(),
        city: form.city.trim(),
        district: form.district.trim() || null,
        postcode: form.postcode.trim() || null,
        description: form.description.trim(),
        latitude: toNum(form.latitude),
        longitude: toNum(form.longitude),
        medianPrice: toNum(form.medianPrice),
        medianPsf: toNum(form.medianPsf),
        avgRentPsf: toNum(form.avgRentPsf),
        rentalYield: toNum(form.rentalYield),
        yoyGrowth: toNum(form.yoyGrowth),
        volume12m: toIntOrNull(form.volume12m),
        image: form.image.trim() || null,
        transit: parseTransitLines(form.transit),
        education: parseSimpleLines(form.education),
        shopping: parseSimpleLines(form.shopping),
        healthcare: parseSimpleLines(form.healthcare),
        groceries: parseSimpleLines(form.groceries),
        parks: parseSimpleLines(form.parks),
      };
      const res = await fetch(editing ? `/api/admin/areas/${editing.id}` : "/api/admin/areas", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Save failed");
      toast.success(editing ? "Area updated" : "Area created");
      setDialogOpen(false);
      void fetchItems(editing ? page : 1);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Save failed";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/areas/${deleteTarget.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Delete failed");
      toast.success("Area deleted");
      setDeleteTarget(null);
      void fetchItems(page);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="rounded-lg border bg-card shadow-sm">
      {/* Toolbar */}
      <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name, slug or city"
            className="pl-8"
            aria-label="Search areas"
          />
        </div>
        <Select value={stateFilter} onValueChange={setStateFilter}>
          <SelectTrigger className="w-full sm:w-[170px]" aria-label="Filter by state">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All states</SelectItem>
            {states.map((s) => (
              <SelectItem key={s} value={s}>{s}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button onClick={openCreate} className="sm:ml-auto">
          <Plus className="h-4 w-4" /> New area
        </Button>
      </div>

      {/* Table */}
      <div className="relative">
        {loading && (
          <div className="absolute inset-0 z-10 flex items-start justify-center bg-background/60 pt-16">
            <Loader2 className="h-5 w-5 animate-spin text-bronze" />
          </div>
        )}
        <Table className="min-w-[860px]">
          <TableHeader>
            <TableRow>
              <TableHead>Area</TableHead>
              <TableHead>State / City</TableHead>
              <TableHead className="text-right">Median psf</TableHead>
              <TableHead className="text-right">Listings</TableHead>
              <TableHead className="text-right">Volume 12m</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 && !loading && (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                  No areas match the current filters
                </TableCell>
              </TableRow>
            )}
            {items.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="max-w-[240px] py-2">
                  <div className="flex items-center gap-2.5">
                    <div className="relative flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
                      {row.image ? (
                         
                        <img src={row.image} alt={row.name} className="h-full w-full object-cover" />
                      ) : (
                        <MapPin className="h-5 w-5 text-muted-foreground" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{row.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{row.slug}</p>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {row.state} / {row.city}
                </TableCell>
                <TableCell className="text-right">{row.medianPsf != null ? formatPsfShort(row.medianPsf) : "—"}</TableCell>
                <TableCell className="text-right">{row.listingsCount}</TableCell>
                <TableCell className="text-right">
                  {row.volume12m != null ? row.volume12m.toLocaleString("en-MY") : "—"}
                </TableCell>
                <TableCell>
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => openEdit(row)}
                      className="h-11 w-11 sm:h-8 sm:w-8"
                      aria-label="Edit area"
                      title="Edit"
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setDeleteTarget(row)}
                      className="h-11 w-11 text-destructive hover:text-destructive sm:h-8 sm:w-8"
                      aria-label="Delete area"
                      title="Delete"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      <div className="flex flex-col items-center justify-between gap-3 border-t px-4 py-3 sm:flex-row">
        <p className="text-xs text-muted-foreground">
          {total === 0 ? "No results" : `Showing ${(page - 1) * PAGE_SIZE + 1} to ${Math.min(page * PAGE_SIZE, total)} of ${total}`}
        </p>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void fetchItems(page - 1)} disabled={page <= 1 || loading}>
            <ChevronLeft className="h-4 w-4" /> Previous
          </Button>
          <span className="text-xs text-muted-foreground">Page {page} of {totalPages}</span>
          <Button variant="outline" size="sm" onClick={() => void fetchItems(page + 1)} disabled={page >= totalPages || loading}>
            Next <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Create / Edit dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto scrollbar-thin sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit area" : "New area"}</DialogTitle>
            <DialogDescription>
              {editing ? "Update the area guide details, amenities and market figures." : "Create an area guide with location and market figures."}
            </DialogDescription>
          </DialogHeader>
          {formError && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {formError}
            </div>
          )}
          <div className="grid gap-5">
            <div className="grid gap-3">
              <SectionTitle>Identity &amp; location</SectionTitle>
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                <Field label="Name" required>
                  <Input value={form.name} onChange={(e) => handleNameChange(e.target.value)} placeholder="e.g. Mont Kiara" />
                </Field>
                <Field label="Slug" required hint="Auto-suggested from the name; edit if needed">
                  <Input value={form.slug} onChange={(e) => setField("slug", e.target.value)} placeholder="mont-kiara" />
                </Field>
                <Field label="State" required>
                  <Input value={form.state} onChange={(e) => setField("state", e.target.value)} placeholder="Kuala Lumpur" />
                </Field>
                <Field label="City" required>
                  <Input value={form.city} onChange={(e) => setField("city", e.target.value)} placeholder="Kuala Lumpur" />
                </Field>
                <Field label="District">
                  <Input value={form.district} onChange={(e) => setField("district", e.target.value)} placeholder="Optional" />
                </Field>
                <Field label="Postcode">
                  <Input value={form.postcode} onChange={(e) => setField("postcode", e.target.value)} placeholder="Optional" />
                </Field>
                <Field label="Latitude" required>
                  <Input type="number" step="any" value={form.latitude} onChange={(e) => setField("latitude", e.target.value)} placeholder="3.1693" />
                </Field>
                <Field label="Longitude" required>
                  <Input type="number" step="any" value={form.longitude} onChange={(e) => setField("longitude", e.target.value)} placeholder="101.6526" />
                </Field>
              </div>
              <Field label="Description" required>
                <Textarea rows={4} value={form.description} onChange={(e) => setField("description", e.target.value)} placeholder="Describe the area, its character and who it suits." />
              </Field>
            </div>

            <div className="grid gap-3">
              <SectionTitle>Market figures</SectionTitle>
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                <Field label="Median price (RM)">
                  <Input type="number" min="0" value={form.medianPrice} onChange={(e) => setField("medianPrice", e.target.value)} placeholder="Optional" />
                </Field>
                <Field label="Median psf (RM)">
                  <Input type="number" min="0" step="any" value={form.medianPsf} onChange={(e) => setField("medianPsf", e.target.value)} placeholder="Optional" />
                </Field>
                <Field label="Average rent psf (RM / month)">
                  <Input type="number" min="0" step="any" value={form.avgRentPsf} onChange={(e) => setField("avgRentPsf", e.target.value)} placeholder="Optional" />
                </Field>
                <Field label="Rental yield (%)">
                  <Input type="number" step="any" value={form.rentalYield} onChange={(e) => setField("rentalYield", e.target.value)} placeholder="Optional" />
                </Field>
                <Field label="YoY growth (%)">
                  <Input type="number" step="any" value={form.yoyGrowth} onChange={(e) => setField("yoyGrowth", e.target.value)} placeholder="Optional" />
                </Field>
                <Field label="Volume 12m">
                  <Input type="number" min="0" value={form.volume12m} onChange={(e) => setField("volume12m", e.target.value)} placeholder="Optional" />
                </Field>
                <Field label="Image URL">
                  <Input value={form.image} onChange={(e) => setField("image", e.target.value)} placeholder="https://..." />
                </Field>
              </div>
            </div>

            <div className="grid gap-3">
              <SectionTitle>Amenities</SectionTitle>
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                <Field label="Transit" hint="One per line: Type | Name | km — e.g. MRT | KLCC Station | 0.4">
                  <Textarea rows={3} value={form.transit} onChange={(e) => setField("transit", e.target.value)} />
                </Field>
                <Field label="Education" hint="One per line: Name | distanceKm — e.g. SJK (C) Lai Meng | 1.2">
                  <Textarea rows={3} value={form.education} onChange={(e) => setField("education", e.target.value)} />
                </Field>
                <Field label="Shopping" hint="One per line: Name | distanceKm — e.g. Mid Valley Megamall | 2.5">
                  <Textarea rows={3} value={form.shopping} onChange={(e) => setField("shopping", e.target.value)} />
                </Field>
                <Field label="Healthcare" hint="One per line: Name | distanceKm — e.g. Gleneagles KL | 3.1">
                  <Textarea rows={3} value={form.healthcare} onChange={(e) => setField("healthcare", e.target.value)} />
                </Field>
                <Field label="Groceries" hint="One per line: Name | distanceKm — e.g. Jaya Grocer | 0.8">
                  <Textarea rows={3} value={form.groceries} onChange={(e) => setField("groceries", e.target.value)} />
                </Field>
                <Field label="Parks" hint="One per line: Name | distanceKm — e.g. KLCC Park | 0.5">
                  <Textarea rows={3} value={form.parks} onChange={(e) => setField("parks", e.target.value)} />
                </Field>
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing ? "Save changes" : "Create area"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this area?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget
                ? `"${deleteTarget.name}" will be permanently removed along with its saved-by users and price alerts. Listings, projects and transactions keep their other data (the area link is cleared).`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
              disabled={deleting}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {deleting && <Loader2 className="h-4 w-4 animate-spin" />} Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
