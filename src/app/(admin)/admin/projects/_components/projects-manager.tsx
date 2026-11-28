"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  BadgeCheck,
  Building2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { formatPsfShort, labelize, parseList, TENURE_LABELS } from "@/lib/format";

const PAGE_SIZE = 20;
const NONE = "NONE";

export type AreaOption = { id: string; name: string; state: string };

export type ProjectListItem = {
  id: string;
  slug: string;
  name: string;
  developer: string;
  type: string;
  tenure: string;
  address: string | null;
  areaId: string | null;
  areaName: string | null;
  completionYear: number | null;
  totalUnits: number | null;
  blocks: number | null;
  floors: number | null;
  maintenanceFee: number | null;
  description: string;
  facilities: string | null;
  image: string | null;
  images: string | null;
  latitude: number | null;
  longitude: number | null;
  medianPsf: number | null;
  priceFrom: number | null;
  status: string;
  verified: boolean;
};

type ApiProject = ProjectListItem & { area?: { name: string } | null };

function mapItem(it: ApiProject): ProjectListItem {
  const { area, ...rest } = it;
  return { ...rest, areaName: it.areaName ?? area?.name ?? null };
}

type FormState = {
  name: string;
  developer: string;
  type: string;
  tenure: string;
  areaId: string;
  completionYear: string;
  totalUnits: string;
  blocks: string;
  floors: string;
  maintenanceFee: string;
  description: string;
  facilities: string;
  address: string;
  latitude: string;
  longitude: string;
  medianPsf: string;
  priceFrom: string;
  image: string;
  images: string;
  status: string;
  verified: boolean;
};

const EMPTY_FORM: FormState = {
  name: "",
  developer: "",
  type: "CONDOMINIUM",
  tenure: "FREEHOLD",
  areaId: NONE,
  completionYear: "",
  totalUnits: "",
  blocks: "",
  floors: "",
  maintenanceFee: "",
  description: "",
  facilities: "",
  address: "",
  latitude: "",
  longitude: "",
  medianPsf: "",
  priceFrom: "",
  image: "",
  images: "",
  status: "ACTIVE",
  verified: false,
};

const STATUS_BADGE: Record<string, string> = {
  ACTIVE: "",
  PENDING: "border-bronze-light bg-bronze-100 text-bronze-dark",
  INACTIVE: "border-transparent bg-muted text-muted-foreground",
};

const PROJECT_TYPES: Record<string, string> = {
  CONDOMINIUM: "Condominium",
  APARTMENT: "Apartment",
  SERVICED_RESIDENCE: "Serviced Residence",
  TOWNHOUSE: "Townhouse",
};

function toNum(v: string): number | null {
  if (v.trim() === "") return null;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
}
function toIntOrNull(v: string): number | null {
  const n = toNum(v);
  return n === null ? null : Math.round(n);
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

export function ProjectsManager({
  initialItems,
  initialTotal,
  areas,
}: {
  initialItems: ProjectListItem[];
  initialTotal: number;
  areas: AreaOption[];
}) {
  const [items, setItems] = useState<ProjectListItem[]>(initialItems);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectListItem | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ProjectListItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const fetchItems = useCallback(
    async (p: number) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ page: String(p), pageSize: String(PAGE_SIZE) });
        if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
        if (statusFilter !== "ALL") params.set("status", statusFilter);
        if (typeFilter !== "ALL") params.set("type", typeFilter);
        const res = await fetch(`/api/admin/projects?${params.toString()}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load projects");
        setItems((json.items as ApiProject[]).map(mapItem));
        setTotal(json.total as number);
        setPage(json.page as number);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to load projects");
      } finally {
        setLoading(false);
      }
    },
    [debouncedQ, statusFilter, typeFilter]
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

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (row: ProjectListItem) => {
    setEditing(row);
    setForm({
      name: row.name,
      developer: row.developer,
      type: row.type,
      tenure: row.tenure,
      areaId: row.areaId ?? NONE,
      completionYear: row.completionYear != null ? String(row.completionYear) : "",
      totalUnits: row.totalUnits != null ? String(row.totalUnits) : "",
      blocks: row.blocks != null ? String(row.blocks) : "",
      floors: row.floors != null ? String(row.floors) : "",
      maintenanceFee: row.maintenanceFee != null ? String(row.maintenanceFee) : "",
      description: row.description,
      facilities: parseList<string>(row.facilities).join(", "),
      address: row.address ?? "",
      latitude: row.latitude != null ? String(row.latitude) : "",
      longitude: row.longitude != null ? String(row.longitude) : "",
      medianPsf: row.medianPsf != null ? String(row.medianPsf) : "",
      priceFrom: row.priceFrom != null ? String(row.priceFrom) : "",
      image: row.image ?? "",
      images: parseList<string>(row.images).join("\n"),
      status: row.status,
      verified: row.verified,
    });
    setFormError(null);
    setDialogOpen(true);
  };

  const patchRow = async (id: string, data: Record<string, unknown>, successMsg: string) => {
    try {
      const res = await fetch(`/api/admin/projects/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Update failed");
      setItems((prev) => prev.map((it) => (it.id === id ? mapItem(json.item as ApiProject) : it)));
      toast.success(successMsg);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    }
  };

  const toggleVerified = (row: ProjectListItem) =>
    patchRow(row.id, { verified: !row.verified }, row.verified ? "Verification removed" : "Project verified");

  const submit = async () => {
    const missing: string[] = [];
    if (!form.name.trim()) missing.push("Name");
    if (!form.developer.trim()) missing.push("Developer");
    if (!form.description.trim()) missing.push("Description");
    if (missing.length > 0) {
      setFormError(`Please fill in the required fields: ${missing.join(", ")}`);
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const body = {
        name: form.name.trim(),
        developer: form.developer.trim(),
        type: form.type,
        tenure: form.tenure,
        areaId: sel(form.areaId),
        completionYear: toIntOrNull(form.completionYear),
        totalUnits: toIntOrNull(form.totalUnits),
        blocks: toIntOrNull(form.blocks),
        floors: toIntOrNull(form.floors),
        maintenanceFee: toNum(form.maintenanceFee),
        description: form.description.trim(),
        facilities: form.facilities.split(",").map((s) => s.trim()).filter(Boolean),
        address: form.address.trim() || null,
        latitude: toNum(form.latitude),
        longitude: toNum(form.longitude),
        medianPsf: toNum(form.medianPsf),
        priceFrom: toNum(form.priceFrom),
        image: form.image.trim() || null,
        images: form.images.split("\n").map((s) => s.trim()).filter(Boolean),
        status: form.status,
        verified: form.verified,
      };
      const res = await fetch(editing ? `/api/admin/projects/${editing.id}` : "/api/admin/projects", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Save failed");
      toast.success(editing ? "Project updated" : "Project created");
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
      const res = await fetch(`/api/admin/projects/${deleteTarget.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Delete failed");
      toast.success("Project deleted");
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
            placeholder="Search name or developer"
            className="pl-8"
            aria-label="Search projects"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-[150px]" aria-label="Filter by status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All statuses</SelectItem>
            {["ACTIVE", "PENDING", "INACTIVE"].map((s) => (
              <SelectItem key={s} value={s}>{labelize(s)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="w-full sm:w-[170px]" aria-label="Filter by type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All types</SelectItem>
            {Object.entries(PROJECT_TYPES).map(([value, label]) => (
              <SelectItem key={value} value={value}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button onClick={openCreate} className="sm:ml-auto">
          <Plus className="h-4 w-4" /> New project
        </Button>
      </div>

      {/* Table */}
      <div className="relative">
        {loading && (
          <div className="absolute inset-0 z-10 flex items-start justify-center bg-background/60 pt-16">
            <Loader2 className="h-5 w-5 animate-spin text-bronze" />
          </div>
        )}
        <Table className="min-w-[980px]">
          <TableHeader>
            <TableRow>
              <TableHead>Project</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Area</TableHead>
              <TableHead>Tenure</TableHead>
              <TableHead className="text-right">Units</TableHead>
              <TableHead className="text-right">Floors</TableHead>
              <TableHead className="text-right">Median psf</TableHead>
              <TableHead>Verified</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 && !loading && (
              <TableRow>
                <TableCell colSpan={10} className="py-10 text-center text-sm text-muted-foreground">
                  No projects match the current filters
                </TableCell>
              </TableRow>
            )}
            {items.map((row) => {
              const thumb = row.image ?? parseList<string>(row.images)[0];
              return (
                <TableRow key={row.id}>
                  <TableCell className="max-w-[240px] py-2">
                    <div className="flex items-center gap-2.5">
                      <div className="relative flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
                        {thumb ? (
                           
                          <img src={thumb} alt={row.name} className="h-full w-full object-cover" />
                        ) : (
                          <Building2 className="h-5 w-5 text-muted-foreground" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium" title={row.name}>{row.name}</p>
                        <p className="truncate text-xs text-muted-foreground">{row.developer}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{PROJECT_TYPES[row.type] ?? labelize(row.type)}</TableCell>
                  <TableCell className="text-muted-foreground">{row.areaName ?? "—"}</TableCell>
                  <TableCell className="text-muted-foreground">{TENURE_LABELS[row.tenure] ?? labelize(row.tenure)}</TableCell>
                  <TableCell className="text-right">{row.totalUnits ?? "—"}</TableCell>
                  <TableCell className="text-right">{row.floors ?? "—"}</TableCell>
                  <TableCell className="text-right">{row.medianPsf != null ? formatPsfShort(row.medianPsf) : "—"}</TableCell>
                  <TableCell>
                    {row.verified ? (
                      <Badge variant="outline" className="border-bronze-light bg-bronze-50 text-bronze-dark">
                        <BadgeCheck className="h-3 w-3" /> Verified
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-transparent bg-muted text-muted-foreground">
                        Unverified
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={STATUS_BADGE[row.status] ?? ""}>
                      {labelize(row.status)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => openEdit(row)}
                        className="h-11 w-11 sm:h-8 sm:w-8"
                        aria-label="Edit project"
                        title="Edit"
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => toggleVerified(row)}
                        className="h-11 w-11 sm:h-8 sm:w-8"
                        aria-label={row.verified ? "Remove verification" : "Verify project"}
                        title={row.verified ? "Remove verification" : "Verify"}
                      >
                        <BadgeCheck className={row.verified ? "h-4 w-4 text-bronze-dark" : "h-4 w-4 text-muted-foreground"} />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setDeleteTarget(row)}
                        className="h-11 w-11 text-destructive hover:text-destructive sm:h-8 sm:w-8"
                        aria-label="Delete project"
                        title="Delete"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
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
            <DialogTitle>{editing ? "Edit project" : "New project"}</DialogTitle>
            <DialogDescription>
              {editing ? "Update the project details." : "Create a development. The URL slug is generated from the name."}
            </DialogDescription>
          </DialogHeader>
          {formError && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {formError}
            </div>
          )}
          <div className="grid gap-5">
            <div className="grid gap-3">
              <SectionTitle>Identity</SectionTitle>
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                <Field label="Name" required>
                  <Input value={form.name} onChange={(e) => setField("name", e.target.value)} placeholder="e.g. Setia Sky Residences" />
                </Field>
                <Field label="Developer" required>
                  <Input value={form.developer} onChange={(e) => setField("developer", e.target.value)} placeholder="e.g. S P Setia" />
                </Field>
                <Field label="Type">
                  <Select value={form.type} onValueChange={(v) => setField("type", v)}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(PROJECT_TYPES).map(([value, label]) => (
                        <SelectItem key={value} value={value}>{label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Tenure">
                  <Select value={form.tenure} onValueChange={(v) => setField("tenure", v)}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(TENURE_LABELS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>{label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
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
                <Field label="Address">
                  <Input value={form.address} onChange={(e) => setField("address", e.target.value)} placeholder="Jalan..." />
                </Field>
              </div>
            </div>

            <div className="grid gap-3">
              <SectionTitle>Building</SectionTitle>
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                <Field label="Completion year">
                  <Input type="number" min="1900" max="2100" value={form.completionYear} onChange={(e) => setField("completionYear", e.target.value)} placeholder="e.g. 2019" />
                </Field>
                <Field label="Total units">
                  <Input type="number" min="0" value={form.totalUnits} onChange={(e) => setField("totalUnits", e.target.value)} placeholder="e.g. 420" />
                </Field>
                <Field label="Blocks">
                  <Input type="number" min="0" value={form.blocks} onChange={(e) => setField("blocks", e.target.value)} placeholder="e.g. 2" />
                </Field>
                <Field label="Floors">
                  <Input type="number" min="0" value={form.floors} onChange={(e) => setField("floors", e.target.value)} placeholder="e.g. 42" />
                </Field>
                <Field label="Maintenance fee (RM psf / month)">
                  <Input type="number" min="0" step="any" value={form.maintenanceFee} onChange={(e) => setField("maintenanceFee", e.target.value)} placeholder="e.g. 0.35" />
                </Field>
                <Field label="Price from (RM)">
                  <Input type="number" min="0" value={form.priceFrom} onChange={(e) => setField("priceFrom", e.target.value)} placeholder="e.g. 480000" />
                </Field>
                <Field label="Median psf (RM)">
                  <Input type="number" min="0" step="any" value={form.medianPsf} onChange={(e) => setField("medianPsf", e.target.value)} placeholder="e.g. 820" />
                </Field>
                <Field label="Latitude">
                  <Input type="number" step="any" value={form.latitude} onChange={(e) => setField("latitude", e.target.value)} placeholder="3.158" />
                </Field>
                <Field label="Longitude">
                  <Input type="number" step="any" value={form.longitude} onChange={(e) => setField("longitude", e.target.value)} placeholder="101.711" />
                </Field>
              </div>
              <Field label="Description" required>
                <Textarea rows={4} value={form.description} onChange={(e) => setField("description", e.target.value)} placeholder="Describe the development, its highlights and location advantages." />
              </Field>
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                <Field label="Facilities" hint="Comma-separated, e.g. Swimming Pool, Gym, Playground">
                  <Textarea rows={3} value={form.facilities} onChange={(e) => setField("facilities", e.target.value)} placeholder="Swimming Pool, Gym, Playground" />
                </Field>
                <Field label="Images" hint="One image URL per line">
                  <Textarea rows={3} value={form.images} onChange={(e) => setField("images", e.target.value)} placeholder={"https://example.com/photo-1.jpg\nhttps://example.com/photo-2.jpg"} />
                </Field>
                <Field label="Cover image URL" hint="Used as the primary thumbnail">
                  <Input value={form.image} onChange={(e) => setField("image", e.target.value)} placeholder="https://..." />
                </Field>
              </div>
            </div>

            <div className="grid gap-3">
              <SectionTitle>Publishing</SectionTitle>
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                <Field label="Status">
                  <Select value={form.status} onValueChange={(v) => setField("status", v)}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {["ACTIVE", "PENDING", "INACTIVE"].map((s) => (
                        <SelectItem key={s} value={s}>{labelize(s)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <div className="flex items-center gap-2 pt-5">
                  <Switch id="proj-verified" checked={form.verified} onCheckedChange={(v) => setField("verified", v)} />
                  <Label htmlFor="proj-verified" className="text-sm">Verified project</Label>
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
              {editing ? "Save changes" : "Create project"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this project?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget
                ? `"${deleteTarget.name}" will be permanently removed. Listings and transactions linked to it keep their other data (the project link is cleared).`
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
