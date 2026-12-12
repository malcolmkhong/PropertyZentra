"use client";

/** Admin properties manager: list state, filters, fetching and moderation / CRUD actions; composes toolbar, table and dialogs. */
import { useState } from "react";
import { toast } from "sonner";
import { TablePagination } from "@/components/admin/table-pagination";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Textarea } from "@/components/ui/textarea";
import { useConfirmDelete } from "@/hooks/use-confirm-delete";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { usePagedList } from "@/hooks/use-paged-list";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { ALL_FILTER, NO_SELECTION, parseList, selectionOrNull, splitList, toInputText, toIntOrNull, toNumberOrNull } from "@/lib/core/format";
import {
  EMPTY_FORM,
  toPropertyListItem,
  PAGE_SIZE,
  type AgentOption,
  type ApiProperty,
  type AreaOption,
  type ProjectOption,
  type PropertyFormState,
  type PropertyListItem,
} from "./properties-types";
import { PropertiesToolbar } from "./properties-toolbar";
import { PropertiesTable } from "./properties-table";
import { PropertyFormDialog } from "./property-form-dialog";

export type { AreaOption, AgentOption, ProjectOption, PropertyListItem } from "./properties-types";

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
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [statusFilter, setStatusFilter] = useState(ALL_FILTER);
  const [typeFilter, setTypeFilter] = useState(ALL_FILTER);
  const [listingTypeFilter, setListingTypeFilter] = useState(ALL_FILTER);

  const list = usePagedList<PropertyListItem, ApiProperty>({
    endpoint: "/api/admin/properties",
    pageSize: PAGE_SIZE,
    filters: { q: debouncedSearch.trim(), status: statusFilter, type: typeFilter, listingType: listingTypeFilter },
    initialItems,
    initialTotal,
    mapItem: toPropertyListItem,
    loadError: "Failed to load properties",
  });

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<PropertyListItem | null>(null);
  const [form, setForm] = useState<PropertyFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const deletion = useConfirmDelete<PropertyListItem>({
    url: (row) => `/api/admin/properties/${row.id}`,
    successMessage: "Property deleted",
    onDeleted: () => void list.fetchPage(list.page),
  });

  const [rejectTarget, setRejectTarget] = useState<PropertyListItem | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [rejecting, setRejecting] = useState(false);

  const setField = <K extends keyof PropertyFormState>(key: K, value: PropertyFormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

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
      price: toInputText(row.price),
      originalPrice: toInputText(row.originalPrice),
      bedrooms: toInputText(row.bedrooms),
      bathrooms: toInputText(row.bathrooms),
      carParks: toInputText(row.carParks),
      builtUp: toInputText(row.builtUp),
      landArea: toInputText(row.landArea),
      floor: toInputText(row.floor),
      totalFloors: toInputText(row.totalFloors),
      tenure: row.tenure,
      furnish: row.furnish ?? NO_SELECTION,
      condition: row.condition ?? NO_SELECTION,
      occupancy: row.occupancy ?? NO_SELECTION,
      facing: row.facing ?? "",
      maintenanceFee: toInputText(row.maintenanceFee),
      areaId: row.areaId ?? NO_SELECTION,
      projectId: row.projectId ?? NO_SELECTION,
      address: row.address,
      postcode: row.postcode ?? "",
      city: row.city ?? "",
      state: row.state ?? "",
      latitude: toInputText(row.latitude),
      longitude: toInputText(row.longitude),
      images: parseList<string>(row.images).join("\n"),
      facilities: parseList<string>(row.facilities).join(", "),
      featured: row.featured,
      status: row.status,
      verification: row.verification,
      agentId: row.agentId ?? NO_SELECTION,
    });
    setFormError(null);
    setDialogOpen(true);
  };

  const patchRow = async (id: string, data: Record<string, unknown>, successMessage: string) => {
    try {
      const result = await apiJson<{ item: ApiProperty }>(
        `/api/admin/properties/${id}`,
        { method: "PATCH", body: JSON.stringify(data) },
        "Update failed"
      );
      list.setItems((rows) => rows.map((row) => (row.id === id ? toPropertyListItem(result.item) : row)));
      toast.success(successMessage);
    } catch (err) {
      toast.error(errorMessage(err, "Update failed"));
    }
  };

  const toggleFeatured = (row: PropertyListItem) =>
    patchRow(row.id, { featured: !row.featured }, row.featured ? "Removed from featured" : "Marked as featured");

  const approveListing = (row: PropertyListItem) =>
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
      await apiJson(
        `/api/admin/properties/${rejectTarget.id}`,
        { method: "PATCH", body: JSON.stringify({ status: "REJECTED", reviewNote: rejectNote.trim() }) },
        "Rejection failed"
      );
      list.setItems((rows) => rows.map((row) => (row.id === rejectTarget.id ? { ...row, status: "REJECTED" } : row)));
      toast.success("Listing rejected — the agent has been notified");
      setRejectTarget(null);
      setRejectNote("");
    } catch (err) {
      toast.error(errorMessage(err, "Rejection failed"));
    } finally {
      setRejecting(false);
    }
  };

  const submit = async () => {
    const missing: string[] = [];
    if (!form.title.trim()) missing.push("Title");
    if (!form.description.trim()) missing.push("Description");
    if (toNumberOrNull(form.price) === null) missing.push("Price");
    if (toNumberOrNull(form.bedrooms) === null) missing.push("Bedrooms");
    if (toNumberOrNull(form.bathrooms) === null) missing.push("Bathrooms");
    if (toNumberOrNull(form.carParks) === null) missing.push("Car parks");
    if (toNumberOrNull(form.builtUp) === null) missing.push("Built-up");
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
        price: toNumberOrNull(form.price),
        originalPrice: toNumberOrNull(form.originalPrice),
        bedrooms: toIntOrNull(form.bedrooms) ?? 0,
        bathrooms: toIntOrNull(form.bathrooms) ?? 0,
        carParks: toIntOrNull(form.carParks) ?? 0,
        builtUp: toNumberOrNull(form.builtUp),
        landArea: toNumberOrNull(form.landArea),
        floor: toIntOrNull(form.floor),
        totalFloors: toIntOrNull(form.totalFloors),
        tenure: form.tenure,
        furnish: selectionOrNull(form.furnish),
        condition: selectionOrNull(form.condition),
        occupancy: selectionOrNull(form.occupancy),
        facing: form.facing.trim() || null,
        maintenanceFee: toNumberOrNull(form.maintenanceFee),
        areaId: selectionOrNull(form.areaId),
        projectId: selectionOrNull(form.projectId),
        address: form.address.trim(),
        postcode: form.postcode.trim() || null,
        city: form.city.trim() || null,
        state: form.state.trim() || null,
        latitude: toNumberOrNull(form.latitude),
        longitude: toNumberOrNull(form.longitude),
        images: splitList(form.images, "\n"),
        facilities: splitList(form.facilities),
        featured: form.featured,
        status: form.status,
        verification: form.verification,
        agentId: selectionOrNull(form.agentId),
      };
      await apiJson(
        editing ? `/api/admin/properties/${editing.id}` : "/api/admin/properties",
        { method: editing ? "PATCH" : "POST", body: JSON.stringify(body) },
        "Save failed"
      );
      toast.success(editing ? "Property updated" : "Property created");
      setDialogOpen(false);
      void list.fetchPage(editing ? list.page : 1);
    } catch (err) {
      const message = errorMessage(err, "Save failed");
      setFormError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-lg border bg-card shadow-sm">
      {/* Toolbar */}
      <PropertiesToolbar
        search={search}
        onSearchChange={setSearch}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        typeFilter={typeFilter}
        onTypeFilterChange={setTypeFilter}
        listingTypeFilter={listingTypeFilter}
        onListingTypeFilterChange={setListingTypeFilter}
        onCreate={openCreate}
      />

      {/* Table */}
      <PropertiesTable
        items={list.items}
        loading={list.loading}
        onToggleFeatured={toggleFeatured}
        onEdit={openEdit}
        onApprove={approveListing}
        onReject={(row) => {
          setRejectNote("");
          setRejectTarget(row);
        }}
        onDelete={deletion.setTarget}
      />

      {/* Pagination */}
      <TablePagination
        total={list.total}
        page={list.page}
        pageSize={PAGE_SIZE}
        totalPages={list.totalPages}
        loading={list.loading}
        onPageChange={(page) => void list.fetchPage(page)}
      />

      {/* Create / Edit dialog */}
      <PropertyFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editing={editing}
        form={form}
        setField={setField}
        formError={formError}
        saving={saving}
        onSubmit={submit}
        areas={areas}
        agents={agents}
        projects={projects}
      />

      {/* Delete confirmation */}
      <ConfirmDialog
        open={deletion.target !== null}
        onOpenChange={(open) => !open && deletion.setTarget(null)}
        title="Delete this property?"
        description={
          deletion.target
            ? `"${deletion.target.title}" will be permanently removed. Listings that users have saved cannot be deleted; set them inactive instead.`
            : ""
        }
        pending={deletion.deleting}
        onConfirm={() => void deletion.confirm()}
      />

      {/* Reject moderation dialog */}
      <ConfirmDialog
        open={rejectTarget !== null}
        onOpenChange={(open) => !open && setRejectTarget(null)}
        title="Reject this listing?"
        description={
          rejectTarget ? `"${rejectTarget.title}" will be marked REJECTED and the agent will be notified with your reason.` : ""
        }
        confirmLabel="Reject listing"
        pending={rejecting}
        confirmDisabled={!rejectNote.trim()}
        onConfirm={() => void confirmReject()}
      >
        <Textarea
          rows={3}
          value={rejectNote}
          onChange={(e) => setRejectNote(e.target.value)}
          placeholder="Reason shown to the agent (required) — e.g. photos unclear, price unrealistic, description mismatch…"
          aria-label="Rejection reason"
        />
      </ConfirmDialog>
    </div>
  );
}
