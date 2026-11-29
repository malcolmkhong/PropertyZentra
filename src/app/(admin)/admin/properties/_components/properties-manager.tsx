"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  BadgeCheck,
  Ban,
  Building2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Star,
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
import {
  formatRM,
  formatDate,
  labelize,
  parseList,
  PROPERTY_TYPE_LABELS,
  STATUS_LABELS,
  TENURE_LABELS,
} from "@/lib/format";

const PAGE_SIZE = 20;
const NONE = "NONE";

export type AreaOption = { id: string; name: string; state: string };
export type AgentOption = { id: string; name: string };
export type ProjectOption = { id: string; name: string; areaId: string | null };

export type PropertyListItem = {
  id: string;
  slug: string;
  title: string;
  description: string;
  listingType: string;
  propertyType: string;
  price: number;
  originalPrice: number | null;
  bedrooms: number;
  bathrooms: number;
  carParks: number;
  builtUp: number;
  landArea: number | null;
  floor: number | null;
  totalFloors: number | null;
  tenure: string;
  furnish: string | null;
  condition: string | null;
  occupancy: string | null;
  facing: string | null;
  maintenanceFee: number | null;
  facilities: string | null;
  images: string;
  areaId: string | null;
  projectId: string | null;
  areaName: string | null;
  projectName: string | null;
  address: string;
  postcode: string | null;
  city: string | null;
  state: string | null;
  latitude: number | null;
  longitude: number | null;
  featured: boolean;
  status: string;
  verification: string;
  agentId: string | null;
  postedAt: string;
};

type ApiProperty = PropertyListItem & {
  area?: { name: string } | null;
  project?: { name: string } | null;
};

function mapItem(it: ApiProperty): PropertyListItem {
  const { area, project, ...rest } = it;
  return {
    ...rest,
    areaName: it.areaName ?? area?.name ?? null,
    projectName: it.projectName ?? project?.name ?? null,
  };
}

type FormState = {
  title: string;
  description: string;
  listingType: string;
  propertyType: string;
  price: string;
  originalPrice: string;
  bedrooms: string;
  bathrooms: string;
  carParks: string;
  builtUp: string;
  landArea: string;
  floor: string;
  totalFloors: string;
  tenure: string;
  furnish: string;
  condition: string;
  occupancy: string;
  facing: string;
  maintenanceFee: string;
  areaId: string;
  projectId: string;
  address: string;
  postcode: string;
  city: string;
  state: string;
  latitude: string;
  longitude: string;
  images: string;
  facilities: string;
  featured: boolean;
  status: string;
  verification: string;
  agentId: string;
};

const EMPTY_FORM: FormState = {
  title: "",
  description: "",
  listingType: "SALE",
  propertyType: "CONDOMINIUM",
  price: "",
  originalPrice: "",
  bedrooms: "",
  bathrooms: "",
  carParks: "",
  builtUp: "",
  landArea: "",
  floor: "",
  totalFloors: "",
  tenure: "FREEHOLD",
  furnish: "PARTLY_FURNISHED",
  condition: "WELL_MAINTAINED",
  occupancy: "VACANT",
  facing: "",
  maintenanceFee: "",
  areaId: NONE,
  projectId: NONE,
  address: "",
  postcode: "",
  city: "",
  state: "",
  latitude: "",
  longitude: "",
  images: "",
  facilities: "",
  featured: false,
  status: "ACTIVE",
  verification: "UNVERIFIED",
  agentId: NONE,
};

const STATUS_BADGE: Record<string, string> = {
  ACTIVE: "",
  PENDING: "border-bronze-light bg-bronze-100 text-bronze-dark",
  SOLD: "border-transparent bg-charcoal text-white",
  RENTED: "border-transparent bg-charcoal-light text-white",
  INACTIVE: "border-transparent bg-muted text-muted-foreground",
  REJECTED: "border-destructive/40 bg-destructive/10 text-destructive",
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

export function PropertiesManager({
  initialItems,
  initialTotal,
  areas,
  agents,
  projects,
}: {
  initialItems: PropertyListItem[];
  initialTotal: number;
  areas: AreaOption[];
  agents: AgentOption[];
  projects: ProjectOption[];
}) {
  const [items, setItems] = useState<PropertyListItem[]>(initialItems);
  const [total, setTotal] = useState(initialTotal);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [listingTypeFilter, setListingTypeFilter] = useState("ALL");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<PropertyListItem | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<PropertyListItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [rejectTarget, setRejectTarget] = useState<PropertyListItem | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [rejecting, setRejecting] = useState(false);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const fetchItems = useCallback(
    async (p: number) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ page: String(p), pageSize: String(PAGE_SIZE) });
        if (debouncedQ.trim()) params.set("q", debouncedQ.trim());
        if (statusFilter !== "ALL") params.set("status", statusFilter);
        if (typeFilter !== "ALL") params.set("type", typeFilter);
        if (listingTypeFilter !== "ALL") params.set("listingType", listingTypeFilter);
        const res = await fetch(`/api/admin/properties?${params.toString()}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load properties");
        setItems((json.items as ApiProperty[]).map(mapItem));
        setTotal(json.total as number);
        setPage(json.page as number);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to load properties");
      } finally {
        setLoading(false);
      }
    },
    [debouncedQ, statusFilter, typeFilter, listingTypeFilter]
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

  const openEdit = (row: PropertyListItem) => {
    setEditing(row);
    setForm({
      title: row.title,
      description: row.description,
      listingType: row.listingType,
      propertyType: row.propertyType,
      price: String(row.price ?? ""),
      originalPrice: row.originalPrice != null ? String(row.originalPrice) : "",
      bedrooms: String(row.bedrooms ?? ""),
      bathrooms: String(row.bathrooms ?? ""),
      carParks: String(row.carParks ?? ""),
      builtUp: String(row.builtUp ?? ""),
      landArea: row.landArea != null ? String(row.landArea) : "",
      floor: row.floor != null ? String(row.floor) : "",
      totalFloors: row.totalFloors != null ? String(row.totalFloors) : "",
      tenure: row.tenure,
      furnish: row.furnish ?? NONE,
      condition: row.condition ?? NONE,
      occupancy: row.occupancy ?? NONE,
      facing: row.facing ?? "",
      maintenanceFee: row.maintenanceFee != null ? String(row.maintenanceFee) : "",
      areaId: row.areaId ?? NONE,
      projectId: row.projectId ?? NONE,
      address: row.address,
      postcode: row.postcode ?? "",
      city: row.city ?? "",
      state: row.state ?? "",
      latitude: row.latitude != null ? String(row.latitude) : "",
      longitude: row.longitude != null ? String(row.longitude) : "",
      images: parseList<string>(row.images).join("\n"),
      facilities: parseList<string>(row.facilities).join(", "),
      featured: row.featured,
      status: row.status,
      verification: row.verification,
      agentId: row.agentId ?? NONE,
    });
    setFormError(null);
    setDialogOpen(true);
  };

  const patchRow = async (id: string, data: Record<string, unknown>, successMsg: string) => {
    try {
      const res = await fetch(`/api/admin/properties/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Update failed");
      setItems((prev) => prev.map((it) => (it.id === id ? mapItem(json.item as ApiProperty) : it)));
      toast.success(successMsg);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    }
  };

  const toggleFeatured = (row: PropertyListItem) =>
    patchRow(row.id, { featured: !row.featured }, row.featured ? "Removed from featured" : "Marked as featured");

  const verifyRow = (row: PropertyListItem) =>
    patchRow(
      row.id,
      { verification: "VERIFIED", ...(row.status === "PENDING" ? { status: "ACTIVE" } : {}) },
      "Listing approved and activated"
    );

  const confirmReject = async () => {
    if (!rejectTarget) return;
    if (!rejectNote.trim()) {
      toast.error("A rejection reason is required.");
      return;
    }
    setRejecting(true);
    try {
      const res = await fetch(`/api/admin/properties/${rejectTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "REJECTED", reviewNote: rejectNote.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Rejection failed");
      setItems((prev) => prev.map((it) => (it.id === rejectTarget.id ? { ...it, status: "REJECTED" } : it)));
      toast.success("Listing rejected — the agent has been notified");
      setRejectTarget(null);
      setRejectNote("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Rejection failed");
    } finally {
      setRejecting(false);
    }
  };

  const submit = async () => {
    const missing: string[] = [];
    if (!form.title.trim()) missing.push("Title");
    if (!form.description.trim()) missing.push("Description");
    if (toNum(form.price) === null) missing.push("Price");
    if (toNum(form.bedrooms) === null) missing.push("Bedrooms");
    if (toNum(form.bathrooms) === null) missing.push("Bathrooms");
    if (toNum(form.carParks) === null) missing.push("Car parks");
    if (toNum(form.builtUp) === null) missing.push("Built-up");
    if (!form.address.trim()) missing.push("Address");
    if (missing.length > 0) {
      setFormError(`Please fill in the required fields: ${missing.join(", ")}`);
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const body = {
        title: form.title.trim(),
        description: form.description.trim(),
        listingType: form.listingType,
        propertyType: form.propertyType,
        price: toNum(form.price),
        originalPrice: toNum(form.originalPrice),
        bedrooms: Math.round(toNum(form.bedrooms) ?? 0),
        bathrooms: Math.round(toNum(form.bathrooms) ?? 0),
        carParks: Math.round(toNum(form.carParks) ?? 0),
        builtUp: toNum(form.builtUp),
        landArea: toNum(form.landArea),
        floor: toNum(form.floor) === null ? null : Math.round(toNum(form.floor)!),
        totalFloors: toNum(form.totalFloors) === null ? null : Math.round(toNum(form.totalFloors)!),
        tenure: form.tenure,
        furnish: sel(form.furnish),
        condition: sel(form.condition),
        occupancy: sel(form.occupancy),
        facing: form.facing.trim() || null,
        maintenanceFee: toNum(form.maintenanceFee),
        areaId: sel(form.areaId),
        projectId: sel(form.projectId),
        address: form.address.trim(),
        postcode: form.postcode.trim() || null,
        city: form.city.trim() || null,
        state: form.state.trim() || null,
        latitude: toNum(form.latitude),
        longitude: toNum(form.longitude),
        images: form.images.split("\n").map((s) => s.trim()).filter(Boolean),
        facilities: form.facilities.split(",").map((s) => s.trim()).filter(Boolean),
        featured: form.featured,
        status: form.status,
        verification: form.verification,
        agentId: sel(form.agentId),
      };
      const res = await fetch(editing ? `/api/admin/properties/${editing.id}` : "/api/admin/properties", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Save failed");
      toast.success(editing ? "Property updated" : "Property created");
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
      const res = await fetch(`/api/admin/properties/${deleteTarget.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Delete failed");
      toast.success("Property deleted");
      setDeleteTarget(null);
      void fetchItems(page);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const filteredProjects = form.areaId !== NONE ? projects.filter((p) => p.areaId === form.areaId) : projects;
  const canVerify = (row: PropertyListItem) => row.verification !== "VERIFIED" || row.status === "PENDING";

  return (
    <div className="rounded-lg border bg-card shadow-sm">
      {/* Toolbar */}
      <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search title or address"
            className="pl-8"
            aria-label="Search properties"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-[150px]" aria-label="Filter by status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All statuses</SelectItem>
            {["ACTIVE", "PENDING", "REJECTED", "SOLD", "RENTED", "INACTIVE"].map((s) => (
              <SelectItem key={s} value={s}>
                {STATUS_LABELS[s] ?? labelize(s)}
              </SelectItem>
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
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={listingTypeFilter} onValueChange={setListingTypeFilter}>
          <SelectTrigger className="w-full sm:w-[130px]" aria-label="Filter by listing type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">Sale &amp; rent</SelectItem>
            <SelectItem value="SALE">For sale</SelectItem>
            <SelectItem value="RENT">For rent</SelectItem>
          </SelectContent>
        </Select>
        <Button onClick={openCreate} className="sm:ml-auto">
          <Plus className="h-4 w-4" /> New property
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
              <TableHead>Listing</TableHead>
              <TableHead className="text-right">Price</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Beds / Baths</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Verification</TableHead>
              <TableHead>Featured</TableHead>
              <TableHead>Posted</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 && !loading && (
              <TableRow>
                <TableCell colSpan={9} className="py-10 text-center text-sm text-muted-foreground">
                  No properties match the current filters
                </TableCell>
              </TableRow>
            )}
            {items.map((row) => {
              const thumb = parseList<string>(row.images)[0];
              return (
                <TableRow key={row.id}>
                  <TableCell className="max-w-[280px] py-2">
                    <div className="flex items-center gap-2.5">
                      <div className="relative flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
                        {thumb ? (
                           
                          <img src={thumb} alt={row.title} className="h-full w-full object-cover" />
                        ) : (
                          <Building2 className="h-5 w-5 text-muted-foreground" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium" title={row.title}>
                          {row.title.length > 40 ? `${row.title.slice(0, 40)}...` : row.title}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {row.areaName ?? row.address}
                        </p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-right">{formatRM(row.price)}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {PROPERTY_TYPE_LABELS[row.propertyType] ?? labelize(row.propertyType)}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {row.bedrooms} bd / {row.bathrooms} ba
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={STATUS_BADGE[row.status] ?? ""}>
                      {STATUS_LABELS[row.status] ?? labelize(row.status)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {row.verification === "VERIFIED" ? (
                      <Badge variant="outline" className="border-bronze-light bg-bronze-50 text-bronze-dark">
                        <BadgeCheck className="h-3 w-3" /> Verified
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-transparent bg-muted text-muted-foreground">
                        {labelize(row.verification)}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => toggleFeatured(row)}
                      className="h-11 w-11 sm:h-8 sm:w-8"
                      aria-label={row.featured ? "Remove from featured" : "Mark as featured"}
                      title={row.featured ? "Remove from featured" : "Mark as featured"}
                    >
                      <Star className={row.featured ? "h-4 w-4 fill-bronze text-bronze" : "h-4 w-4 text-muted-foreground"} />
                    </Button>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{formatDate(row.postedAt)}</TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => openEdit(row)}
                        className="h-11 w-11 sm:h-8 sm:w-8"
                        aria-label="Edit property"
                        title="Edit"
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => verifyRow(row)}
                        disabled={!canVerify(row)}
                        className="h-11 w-11 sm:h-8 sm:w-8"
                        aria-label="Approve property"
                        title="Approve (sets VERIFIED, activates pending)"
                      >
                        <ShieldCheck className="h-4 w-4 text-bronze-dark" />
                      </Button>
                      {row.status !== "REJECTED" && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            setRejectNote("");
                            setRejectTarget(row);
                          }}
                          className="h-11 w-11 sm:h-8 sm:w-8"
                          aria-label="Reject property"
                          title="Reject with a reason (agent is notified)"
                        >
                          <Ban className="h-4 w-4 text-destructive" />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setDeleteTarget(row)}
                        className="h-11 w-11 text-destructive hover:text-destructive sm:h-8 sm:w-8"
                        aria-label="Delete property"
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
          <Button
            variant="outline"
            size="sm"
            onClick={() => void fetchItems(page - 1)}
            disabled={page <= 1 || loading}
          >
            <ChevronLeft className="h-4 w-4" /> Previous
          </Button>
          <span className="text-xs text-muted-foreground">
            Page {page} of {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void fetchItems(page + 1)}
            disabled={page >= totalPages || loading}
          >
            Next <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Create / Edit dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto scrollbar-thin sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit property" : "New property"}</DialogTitle>
            <DialogDescription>
              {editing ? "Update the listing details and publishing state." : "Create a new listing. The URL slug is generated from the title."}
            </DialogDescription>
          </DialogHeader>
          {formError && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {formError}
            </div>
          )}
          <div className="grid gap-5">
            <div className="grid gap-3">
              <SectionTitle>Basics</SectionTitle>
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                <Field label="Title" required>
                  <Input value={form.title} onChange={(e) => setField("title", e.target.value)} placeholder="e.g. Renovated 3R2B condo near KLCC" />
                </Field>
                <Field label="Listing type" required>
                  <Select value={form.listingType} onValueChange={(v) => setField("listingType", v)}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="SALE">For sale</SelectItem>
                      <SelectItem value="RENT">For rent</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Property type" required>
                  <Select value={form.propertyType} onValueChange={(v) => setField("propertyType", v)}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(PROPERTY_TYPE_LABELS).map(([value, label]) => (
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
                <Field label="Price (RM)" required>
                  <Input type="number" min="0" value={form.price} onChange={(e) => setField("price", e.target.value)} placeholder="650000" />
                </Field>
                <Field label="Original price (RM)" hint="Previous asking price, for price-reduction tracking">
                  <Input type="number" min="0" value={form.originalPrice} onChange={(e) => setField("originalPrice", e.target.value)} placeholder="Optional" />
                </Field>
                <Field label="Bedrooms" required>
                  <Input type="number" min="0" value={form.bedrooms} onChange={(e) => setField("bedrooms", e.target.value)} placeholder="3" />
                </Field>
                <Field label="Bathrooms" required>
                  <Input type="number" min="0" value={form.bathrooms} onChange={(e) => setField("bathrooms", e.target.value)} placeholder="2" />
                </Field>
                <Field label="Car parks" required>
                  <Input type="number" min="0" value={form.carParks} onChange={(e) => setField("carParks", e.target.value)} placeholder="1" />
                </Field>
                <Field label="Built-up (sqft)" required>
                  <Input type="number" min="1" value={form.builtUp} onChange={(e) => setField("builtUp", e.target.value)} placeholder="1050" />
                </Field>
                <Field label="Land area (sqft)" hint="For landed properties">
                  <Input type="number" min="0" value={form.landArea} onChange={(e) => setField("landArea", e.target.value)} placeholder="Optional" />
                </Field>
                <Field label="Maintenance fee (RM / month)">
                  <Input type="number" min="0" value={form.maintenanceFee} onChange={(e) => setField("maintenanceFee", e.target.value)} placeholder="Optional" />
                </Field>
                <Field label="Floor">
                  <Input type="number" min="0" value={form.floor} onChange={(e) => setField("floor", e.target.value)} placeholder="Optional" />
                </Field>
                <Field label="Total floors">
                  <Input type="number" min="0" value={form.totalFloors} onChange={(e) => setField("totalFloors", e.target.value)} placeholder="Optional" />
                </Field>
                <Field label="Furnishing">
                  <Select value={form.furnish} onValueChange={(v) => setField("furnish", v)}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Not specified</SelectItem>
                      {["FULLY_FURNISHED", "PARTLY_FURNISHED", "UNFURNISHED"].map((v) => (
                        <SelectItem key={v} value={v}>{labelize(v)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Condition">
                  <Select value={form.condition} onValueChange={(v) => setField("condition", v)}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Not specified</SelectItem>
                      {["RENOVATED", "WELL_MAINTAINED", "NEEDS_REFURBISHMENT", "ORIGINAL"].map((v) => (
                        <SelectItem key={v} value={v}>{labelize(v)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Occupancy">
                  <Select value={form.occupancy} onValueChange={(v) => setField("occupancy", v)}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Not specified</SelectItem>
                      {["VACANT", "OWNER_OCCUPIED", "TENANT_OCCUPIED"].map((v) => (
                        <SelectItem key={v} value={v}>{labelize(v)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Facing">
                  <Input value={form.facing} onChange={(e) => setField("facing", e.target.value)} placeholder="e.g. North" />
                </Field>
              </div>
              <Field label="Description" required>
                <Textarea rows={4} value={form.description} onChange={(e) => setField("description", e.target.value)} placeholder="Describe the unit, condition, nearby amenities and selling points." />
              </Field>
            </div>

            <div className="grid gap-3">
              <SectionTitle>Location</SectionTitle>
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                <Field label="Area">
                  <Select value={form.areaId} onValueChange={(v) => setField("areaId", v)}>
                    <SelectTrigger className="w-full"><SelectValue placeholder="Select area" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>No area</SelectItem>
                      {areas.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.name} ({a.state})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Project" hint="Filtered by the selected area">
                  <Select value={form.projectId} onValueChange={(v) => setField("projectId", v)}>
                    <SelectTrigger className="w-full"><SelectValue placeholder="Select project" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>No project</SelectItem>
                      {filteredProjects.map((p) => (
                        <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Address" required>
                  <Input value={form.address} onChange={(e) => setField("address", e.target.value)} placeholder="Unit, street, building" />
                </Field>
                <Field label="Postcode">
                  <Input value={form.postcode} onChange={(e) => setField("postcode", e.target.value)} placeholder="50450" />
                </Field>
                <Field label="City">
                  <Input value={form.city} onChange={(e) => setField("city", e.target.value)} placeholder="Kuala Lumpur" />
                </Field>
                <Field label="State">
                  <Input value={form.state} onChange={(e) => setField("state", e.target.value)} placeholder="Kuala Lumpur" />
                </Field>
                <Field label="Latitude">
                  <Input type="number" step="any" value={form.latitude} onChange={(e) => setField("latitude", e.target.value)} placeholder="3.158" />
                </Field>
                <Field label="Longitude">
                  <Input type="number" step="any" value={form.longitude} onChange={(e) => setField("longitude", e.target.value)} placeholder="101.711" />
                </Field>
              </div>
            </div>

            <div className="grid gap-3">
              <SectionTitle>Media &amp; features</SectionTitle>
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                <Field label="Images" hint="One image URL per line">
                  <Textarea rows={3} value={form.images} onChange={(e) => setField("images", e.target.value)} placeholder={"https://example.com/photo-1.jpg\nhttps://example.com/photo-2.jpg"} />
                </Field>
                <Field label="Facilities" hint="Comma-separated, e.g. Swimming Pool, Gym, 24-hour Security">
                  <Textarea rows={3} value={form.facilities} onChange={(e) => setField("facilities", e.target.value)} placeholder="Swimming Pool, Gym, 24-hour Security" />
                </Field>
              </div>
            </div>

            <div className="grid gap-3">
              <SectionTitle>Publishing</SectionTitle>
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                <Field label="Agent">
                  <Select value={form.agentId} onValueChange={(v) => setField("agentId", v)}>
                    <SelectTrigger className="w-full"><SelectValue placeholder="Select agent" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>No agent</SelectItem>
                      {agents.map((a) => (
                        <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Status">
                  <Select value={form.status} onValueChange={(v) => setField("status", v)}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {["ACTIVE", "PENDING", "SOLD", "RENTED", "INACTIVE"].map((s) => (
                        <SelectItem key={s} value={s}>{STATUS_LABELS[s] ?? labelize(s)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Verification">
                  <Select value={form.verification} onValueChange={(v) => setField("verification", v)}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {["VERIFIED", "AGENT_SUBMITTED", "UNVERIFIED"].map((v) => (
                        <SelectItem key={v} value={v}>{labelize(v)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <div className="flex items-center gap-2 pt-5">
                  <Switch id="prop-featured" checked={form.featured} onCheckedChange={(v) => setField("featured", v)} />
                  <Label htmlFor="prop-featured" className="text-sm">Featured listing</Label>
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
              {editing ? "Save changes" : "Create property"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this property?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget ? `"${deleteTarget.title}" will be permanently removed. Listings that users have saved cannot be deleted; set them inactive instead.` : ""}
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

      {/* Reject moderation dialog */}
      <AlertDialog open={rejectTarget !== null} onOpenChange={(open) => !open && setRejectTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reject this listing?</AlertDialogTitle>
            <AlertDialogDescription>
              {rejectTarget ? `"${rejectTarget.title}" will be marked REJECTED and the agent will be notified with your reason.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea
            rows={3}
            value={rejectNote}
            onChange={(e) => setRejectNote(e.target.value)}
            placeholder="Reason shown to the agent (required) — e.g. photos unclear, price unrealistic, description mismatch…"
            aria-label="Rejection reason"
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={rejecting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void confirmReject();
              }}
              disabled={rejecting || !rejectNote.trim()}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {rejecting && <Loader2 className="h-4 w-4 animate-spin" />} Reject listing
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
