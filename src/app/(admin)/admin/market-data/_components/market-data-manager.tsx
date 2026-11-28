"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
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
import { formatDateTime, formatPsfShort, formatRM, labelize } from "@/lib/format";

const PAGE_SIZE = 20;

export type MarketDataListItem = {
  id: string;
  period: string;
  scope: string;
  scopeValue: string;
  medianPrice: number;
  medianPsf: number;
  volume: number;
  yoyChange: number | null;
  source: string;
  verified: boolean;
  updatedAt: string;
};

type FormState = {
  period: string;
  scope: string;
  scopeValue: string;
  medianPrice: string;
  medianPsf: string;
  volume: string;
  yoyChange: string;
  source: string;
  verified: boolean;
};

const EMPTY_FORM: FormState = {
  period: "",
  scope: "NATIONAL",
  scopeValue: "Malaysia",
  medianPrice: "",
  medianPsf: "",
  volume: "",
  yoyChange: "",
  source: "NAPIC (sample)",
  verified: false,
};

const SCOPES: Record<string, string> = {
  NATIONAL: "National",
  STATE: "State",
  AREA: "Area",
  TYPE: "Property type",
};

const SCOPE_BADGE: Record<string, string> = {
  NATIONAL: "border-transparent bg-charcoal text-white",
  STATE: "",
  AREA: "border-bronze-light bg-bronze-50 text-bronze-dark",
  TYPE: "border-transparent bg-muted text-muted-foreground",
};

function toNum(v: string): number | null {
  if (v.trim() === "") return null;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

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

export function MarketDataManager({
  initialItems,
  initialTotal,
}: {
  initialItems: MarketDataListItem[];
  initialTotal: number;
}) {
  const [items, setItems] = useState<MarketDataListItem[]>(initialItems);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  const [scopeFilter, setScopeFilter] = useState("ALL");
  const [scopeValueFilter, setScopeValueFilter] = useState("");
  const [debouncedScopeValue, setDebouncedScopeValue] = useState("");
  const [periodFilter, setPeriodFilter] = useState("");
  const [debouncedPeriod, setDebouncedPeriod] = useState("");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<MarketDataListItem | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<MarketDataListItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const fetchItems = useCallback(
    async (p: number) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ page: String(p), pageSize: String(PAGE_SIZE) });
        if (scopeFilter !== "ALL") params.set("scope", scopeFilter);
        if (debouncedScopeValue.trim()) params.set("scopeValue", debouncedScopeValue.trim());
        if (debouncedPeriod.trim()) params.set("period", debouncedPeriod.trim());
        const res = await fetch(`/api/admin/market-data?${params.toString()}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load market data");
        setItems(json.items as MarketDataListItem[]);
        setTotal(json.total as number);
        setPage(json.page as number);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to load market data");
      } finally {
        setLoading(false);
      }
    },
    [scopeFilter, debouncedScopeValue, debouncedPeriod]
  );

  useEffect(() => {
    const t = setTimeout(() => setDebouncedScopeValue(scopeValueFilter), 350);
    return () => clearTimeout(t);
  }, [scopeValueFilter]);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedPeriod(periodFilter), 350);
    return () => clearTimeout(t);
  }, [periodFilter]);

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

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (row: MarketDataListItem) => {
    setEditing(row);
    setForm({
      period: row.period,
      scope: row.scope,
      scopeValue: row.scopeValue,
      medianPrice: String(row.medianPrice ?? ""),
      medianPsf: String(row.medianPsf ?? ""),
      volume: String(row.volume ?? ""),
      yoyChange: row.yoyChange != null ? String(row.yoyChange) : "",
      source: row.source,
      verified: row.verified,
    });
    setFormError(null);
    setDialogOpen(true);
  };

  const submit = async () => {
    const missing: string[] = [];
    if (!form.period.trim()) missing.push("Period");
    if (!form.scopeValue.trim()) missing.push("Scope value");
    if (toNum(form.medianPrice) === null) missing.push("Median price");
    if (toNum(form.medianPsf) === null) missing.push("Median psf");
    if (toNum(form.volume) === null) missing.push("Volume");
    if (missing.length > 0) {
      setFormError(`Please fill in the required fields: ${missing.join(", ")}`);
      return;
    }
    if (!/^\d{4}-\d{2}$/.test(form.period.trim())) {
      setFormError("Period must be in YYYY-MM format (e.g. 2025-06)");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const body = {
        period: form.period.trim(),
        scope: form.scope,
        scopeValue: form.scopeValue.trim(),
        medianPrice: toNum(form.medianPrice),
        medianPsf: toNum(form.medianPsf),
        volume: Math.round(toNum(form.volume)!),
        yoyChange: toNum(form.yoyChange),
        source: form.source.trim() || "NAPIC (sample)",
        verified: form.verified,
      };
      const res = await fetch(editing ? `/api/admin/market-data/${editing.id}` : "/api/admin/market-data", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Save failed");
      toast.success(editing ? "Market data updated" : json.upserted ? "Existing point overwritten" : "Market data created");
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
      const res = await fetch(`/api/admin/market-data/${deleteTarget.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Delete failed");
      toast.success("Market data deleted");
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
        <Select value={scopeFilter} onValueChange={setScopeFilter}>
          <SelectTrigger className="w-full sm:w-[150px]" aria-label="Filter by scope">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All scopes</SelectItem>
            {Object.entries(SCOPES).map(([value, label]) => (
              <SelectItem key={value} value={value}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          value={scopeValueFilter}
          onChange={(e) => setScopeValueFilter(e.target.value)}
          placeholder="Scope value, e.g. klcc"
          className="w-full sm:w-[180px]"
          aria-label="Filter by scope value"
        />
        <Input
          value={periodFilter}
          onChange={(e) => setPeriodFilter(e.target.value)}
          placeholder="Period, e.g. 2025-06"
          className="w-full sm:w-[150px]"
          aria-label="Filter by period"
        />
        <Button onClick={openCreate} className="sm:ml-auto">
          <Plus className="h-4 w-4" /> New market data
        </Button>
      </div>

      {/* Table */}
      <div className="relative">
        {loading && (
          <div className="absolute inset-0 z-10 flex items-start justify-center bg-background/60 pt-16">
            <Loader2 className="h-5 w-5 animate-spin text-bronze" />
          </div>
        )}
        <Table className="min-w-[900px]">
          <TableHeader>
            <TableRow>
              <TableHead>Period</TableHead>
              <TableHead>Scope</TableHead>
              <TableHead>Scope value</TableHead>
              <TableHead className="text-right">Median price</TableHead>
              <TableHead className="text-right">Median psf</TableHead>
              <TableHead className="text-right">Volume</TableHead>
              <TableHead className="text-right">YoY</TableHead>
              <TableHead>Source</TableHead>
              <TableHead>Updated</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 && !loading && (
              <TableRow>
                <TableCell colSpan={10} className="py-10 text-center text-sm text-muted-foreground">
                  No market data matches the current filters
                </TableCell>
              </TableRow>
            )}
            {items.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="font-medium">{row.period}</TableCell>
                <TableCell>
                  <Badge variant="outline" className={SCOPE_BADGE[row.scope] ?? ""}>
                    {labelize(row.scope)}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground">{row.scopeValue}</TableCell>
                <TableCell className="text-right">{formatRM(row.medianPrice)}</TableCell>
                <TableCell className="text-right">{formatPsfShort(row.medianPsf)}</TableCell>
                <TableCell className="text-right">{row.volume.toLocaleString("en-MY")}</TableCell>
                <TableCell className="text-right">
                  {row.yoyChange != null ? `${row.yoyChange > 0 ? "+" : ""}${row.yoyChange.toFixed(1)}%` : "—"}
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">{row.source}</span>
                    {row.verified && (
                      <Badge variant="outline" className="border-bronze-light bg-bronze-50 text-bronze-dark">
                        Verified
                      </Badge>
                    )}
                  </div>
                </TableCell>
                <TableCell className="text-muted-foreground">{formatDateTime(row.updatedAt)}</TableCell>
                <TableCell>
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => openEdit(row)}
                      className="h-11 w-11 sm:h-8 sm:w-8"
                      aria-label="Edit market data"
                      title="Edit"
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setDeleteTarget(row)}
                      className="h-11 w-11 text-destructive hover:text-destructive sm:h-8 sm:w-8"
                      aria-label="Delete market data"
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
        <DialogContent className="max-h-[90vh] overflow-y-auto scrollbar-thin sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit market data" : "New market data"}</DialogTitle>
            <DialogDescription>
              {editing
                ? "Update this statistics point."
                : "Create a statistics point. Keys are unique by period, scope and scope value."}
            </DialogDescription>
          </DialogHeader>
          {formError && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
            <Field label="Period" required hint="YYYY-MM, e.g. 2025-06">
              <Input value={form.period} onChange={(e) => setField("period", e.target.value)} placeholder="2025-06" />
            </Field>
            <Field label="Scope" required>
              <Select value={form.scope} onValueChange={(v) => setField("scope", v)}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(SCOPES).map(([value, label]) => (
                    <SelectItem key={value} value={value}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <div className="sm:col-span-2">
              <Field
                label="Scope value"
                required
                hint="Malaysia for national, a state name, an area slug (e.g. klcc), or a property type (e.g. CONDOMINIUM)"
              >
                <Input value={form.scopeValue} onChange={(e) => setField("scopeValue", e.target.value)} placeholder="Malaysia" />
              </Field>
            </div>
            <Field label="Median price (RM)" required>
              <Input type="number" min="0" value={form.medianPrice} onChange={(e) => setField("medianPrice", e.target.value)} placeholder="580000" />
            </Field>
            <Field label="Median psf (RM)" required>
              <Input type="number" min="0" step="any" value={form.medianPsf} onChange={(e) => setField("medianPsf", e.target.value)} placeholder="520" />
            </Field>
            <Field label="Volume" required hint="Number of transactions in the period">
              <Input type="number" min="0" value={form.volume} onChange={(e) => setField("volume", e.target.value)} placeholder="1200" />
            </Field>
            <Field label="YoY change (%)">
              <Input type="number" step="any" value={form.yoyChange} onChange={(e) => setField("yoyChange", e.target.value)} placeholder="Optional" />
            </Field>
            <Field label="Source">
              <Input value={form.source} onChange={(e) => setField("source", e.target.value)} placeholder="NAPIC (sample)" />
            </Field>
            <div className="flex items-center gap-2 pt-5">
              <Switch id="stat-verified" checked={form.verified} onCheckedChange={(v) => setField("verified", v)} />
              <Label htmlFor="stat-verified" className="text-sm">Verified</Label>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing ? "Save changes" : "Create market data"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this market data point?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget
                ? `The ${deleteTarget.period} ${labelize(deleteTarget.scope)} point for "${deleteTarget.scopeValue}" will be permanently removed.`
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
