"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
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
import { formatPsf, formatRM, formatSqft, formatDate, labelize, PROPERTY_TYPE_LABELS, TENURE_LABELS } from "@/lib/format";

const PAGE_SIZE = 20;
const NONE = "NONE";

export type AreaOption = { id: string; name: string; state: string };

export type TransactionListItem = {
  id: string;
  date: string;
  price: number;
  psf: number;
  size: number;
  propertyType: string;
  tenure: string | null;
  bedrooms: number | null;
  address: string | null;
  projectName: string | null;
  areaId: string | null;
  areaName: string | null;
  state: string | null;
  source: string;
  isSample: boolean;
};

type ApiTransaction = TransactionListItem & { area?: { name: string } | null };

function mapItem(it: ApiTransaction): TransactionListItem {
  const { area, ...rest } = it;
  return { ...rest, areaName: it.areaName ?? area?.name ?? null };
}

type FormState = {
  date: string;
  price: string;
  size: string;
  propertyType: string;
  tenure: string;
  bedrooms: string;
  address: string;
  projectName: string;
  areaId: string;
  state: string;
  source: string;
  isSample: boolean;
};

const EMPTY_FORM: FormState = {
  date: "",
  price: "",
  size: "",
  propertyType: "CONDOMINIUM",
  tenure: "FREEHOLD",
  bedrooms: "",
  address: "",
  projectName: "",
  areaId: NONE,
  state: "",
  source: "NAPIC (sample)",
  isSample: true,
};

function toNum(v: string): number | null {
  if (v.trim() === "") return null;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
}
function sel(v: string): string | null {
  return v && v !== NONE ? v : null;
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

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <p className="text-[11px] font-semibold uppercase tracking-wider text-bronze-dark">{children}</p>;
}

export function TransactionsManager({
  initialItems,
  initialTotal,
  areas,
}: {
  initialItems: TransactionListItem[];
  initialTotal: number;
  areas: AreaOption[];
}) {
  const [items, setItems] = useState<TransactionListItem[]>(initialItems);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  const [areaFilter, setAreaFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [fromFilter, setFromFilter] = useState("");
  const [toFilter, setToFilter] = useState("");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<TransactionListItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const fetchItems = useCallback(
    async (p: number) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ page: String(p), pageSize: String(PAGE_SIZE) });
        if (areaFilter !== "ALL") params.set("area", areaFilter);
        if (typeFilter !== "ALL") params.set("type", typeFilter);
        if (fromFilter) params.set("from", fromFilter);
        if (toFilter) params.set("to", toFilter);
        const res = await fetch(`/api/admin/transactions?${params.toString()}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load transactions");
        setItems((json.items as ApiTransaction[]).map(mapItem));
        setTotal(json.total as number);
        setPage(json.page as number);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to load transactions");
      } finally {
        setLoading(false);
      }
    },
    [areaFilter, typeFilter, fromFilter, toFilter]
  );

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
    setForm({ ...EMPTY_FORM, date: new Date().toISOString().slice(0, 10) });
    setFormError(null);
    setDialogOpen(true);
  };

  const submit = async () => {
    const missing: string[] = [];
    if (!form.date) missing.push("Date");
    if (toNum(form.price) === null) missing.push("Price");
    if (toNum(form.size) === null) missing.push("Size");
    if (missing.length > 0) {
      setFormError(`Please fill in the required fields: ${missing.join(", ")}`);
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const body = {
        date: form.date,
        price: toNum(form.price),
        size: toNum(form.size),
        propertyType: form.propertyType,
        tenure: sel(form.tenure),
        bedrooms: toNum(form.bedrooms) === null ? null : Math.round(toNum(form.bedrooms)!),
        address: form.address.trim() || null,
        projectName: form.projectName.trim() || null,
        areaId: sel(form.areaId),
        state: form.state.trim() || null,
        source: form.source.trim() || "NAPIC (sample)",
        isSample: form.isSample,
      };
      const res = await fetch("/api/admin/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Save failed");
      toast.success("Transaction recorded");
      setDialogOpen(false);
      void fetchItems(1);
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
      const res = await fetch(`/api/admin/transactions/${deleteTarget.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Delete failed");
      toast.success("Transaction deleted");
      setDeleteTarget(null);
      void fetchItems(page);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const psfPreview = toNum(form.price) !== null && toNum(form.size) !== null && toNum(form.size)! > 0
    ? formatPsf(toNum(form.price)! / toNum(form.size)!)
    : "—";

  return (
    <div className="rounded-lg border bg-card shadow-sm">
      {/* Toolbar */}
      <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:flex-wrap sm:items-center">
        <Select value={areaFilter} onValueChange={setAreaFilter}>
          <SelectTrigger className="w-full sm:w-[170px]" aria-label="Filter by area">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All areas</SelectItem>
            {areas.map((a) => (
              <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="w-full sm:w-[170px]" aria-label="Filter by property type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All types</SelectItem>
            {Object.entries(PROPERTY_TYPE_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-2">
          <div className="flex flex-col gap-1">
            <Label className="text-[10px] text-muted-foreground">From</Label>
            <Input
              type="date"
              value={fromFilter}
              onChange={(e) => setFromFilter(e.target.value)}
              className="w-full sm:w-[150px]"
              aria-label="Transactions from date"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label className="text-[10px] text-muted-foreground">To</Label>
            <Input
              type="date"
              value={toFilter}
              onChange={(e) => setToFilter(e.target.value)}
              className="w-full sm:w-[150px]"
              aria-label="Transactions to date"
            />
          </div>
        </div>
        <Button onClick={openCreate} className="sm:ml-auto">
          <Plus className="h-4 w-4" /> New transaction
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
              <TableHead>Date</TableHead>
              <TableHead>Area</TableHead>
              <TableHead>Type</TableHead>
              <TableHead className="text-right">Size</TableHead>
              <TableHead className="text-right">Psf</TableHead>
              <TableHead className="text-right">Price</TableHead>
              <TableHead>Source</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 && !loading && (
              <TableRow>
                <TableCell colSpan={8} className="py-10 text-center text-sm text-muted-foreground">
                  No transactions match the current filters
                </TableCell>
              </TableRow>
            )}
            {items.map((row) => (
              <TableRow key={row.id}>
                <TableCell>{formatDate(row.date)}</TableCell>
                <TableCell className="text-muted-foreground">{row.areaName ?? "—"}</TableCell>
                <TableCell className="text-muted-foreground">
                  {PROPERTY_TYPE_LABELS[row.propertyType] ?? labelize(row.propertyType)}
                </TableCell>
                <TableCell className="text-right">{formatSqft(row.size)}</TableCell>
                <TableCell className="text-right">{formatPsf(row.psf)}</TableCell>
                <TableCell className="text-right font-medium">{formatRM(row.price)}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">{row.source}</span>
                    {row.isSample && (
                      <Badge variant="outline" className="border-bronze-light bg-bronze-50 text-bronze-dark">
                        Sample
                      </Badge>
                    )}
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex items-center justify-end">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setDeleteTarget(row)}
                      className="h-11 w-11 text-destructive hover:text-destructive sm:h-8 sm:w-8"
                      aria-label="Delete transaction"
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

      {/* Create dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto scrollbar-thin sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>New transaction</DialogTitle>
            <DialogDescription>
              Record a subsale transaction. Psf is computed automatically from price and size.
            </DialogDescription>
          </DialogHeader>
          {formError && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {formError}
            </div>
          )}
          <div className="grid gap-5">
            <div className="grid gap-3">
              <SectionTitle>Transaction</SectionTitle>
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                <Field label="Date" required>
                  <Input type="date" value={form.date} onChange={(e) => setField("date", e.target.value)} />
                </Field>
                <Field label="Property type">
                  <Select value={form.propertyType} onValueChange={(v) => setField("propertyType", v)}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(PROPERTY_TYPE_LABELS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>{label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Price (RM)" required>
                  <Input type="number" min="0" value={form.price} onChange={(e) => setField("price", e.target.value)} placeholder="560000" />
                </Field>
                <Field label="Size (sqft)" required>
                  <Input type="number" min="1" value={form.size} onChange={(e) => setField("size", e.target.value)} placeholder="950" />
                </Field>
                <Field label="Computed psf">
                  <div className="flex h-9 items-center rounded-md border bg-muted px-3 text-sm text-muted-foreground" aria-live="polite">
                    {psfPreview}
                  </div>
                </Field>
                <Field label="Tenure">
                  <Select value={form.tenure} onValueChange={(v) => setField("tenure", v)}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Not specified</SelectItem>
                      {Object.entries(TENURE_LABELS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>{label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Bedrooms">
                  <Input type="number" min="0" value={form.bedrooms} onChange={(e) => setField("bedrooms", e.target.value)} placeholder="Optional" />
                </Field>
                <Field label="Area">
                  <Select value={form.areaId} onValueChange={(v) => setField("areaId", v)}>
                    <SelectTrigger className="w-full"><SelectValue placeholder="Select area" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>No area</SelectItem>
                      {areas.map((a) => (
                        <SelectItem key={a.id} value={a.id}>{a.name} ({a.state})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Project name">
                  <Input value={form.projectName} onChange={(e) => setField("projectName", e.target.value)} placeholder="e.g. The Troika" />
                </Field>
                <Field label="Address">
                  <Input value={form.address} onChange={(e) => setField("address", e.target.value)} placeholder="Optional" />
                </Field>
                <Field label="State">
                  <Input value={form.state} onChange={(e) => setField("state", e.target.value)} placeholder="e.g. Kuala Lumpur" />
                </Field>
                <Field label="Source">
                  <Input value={form.source} onChange={(e) => setField("source", e.target.value)} placeholder="NAPIC (sample)" />
                </Field>
                <div className="flex items-center gap-2 pt-5">
                  <Switch id="tx-sample" checked={form.isSample} onCheckedChange={(v) => setField("isSample", v)} />
                  <Label htmlFor="tx-sample" className="text-sm">
                    Sample record
                    <span className="block text-[11px] font-normal text-muted-foreground">
                      Sample rows are clearly labelled, never shown as live NAPIC data
                    </span>
                  </Label>
                </div>
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Record transaction
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this transaction?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget
                ? `The ${formatRM(deleteTarget.price)} record from ${formatDate(deleteTarget.date)} will be permanently removed.`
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
