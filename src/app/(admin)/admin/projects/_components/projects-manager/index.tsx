"use client";

/** Admin projects manager: list state, filters, pagination, verify toggle and create / edit / delete flows. */
import { useState } from "react";
import { toast } from "sonner";
import { TablePagination } from "@/components/admin/table-pagination";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useConfirmDelete } from "@/hooks/use-confirm-delete";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { usePagedList } from "@/hooks/use-paged-list";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { ALL_FILTER, NO_SELECTION, parseList, selectionOrNull, splitList, toInputText, toIntOrNull, toNumberOrNull } from "@/lib/core/format";
import {
  EMPTY_FORM,
  toProjectListItem,
  PAGE_SIZE,
  type ApiProject,
  type AreaOption,
  type ProjectFormState,
  type ProjectListItem,
} from "./projects-types";
import { ProjectsToolbar } from "./projects-toolbar";
import { ProjectsTable } from "./projects-table";
import { ProjectFormDialog } from "./project-form-dialog";

export type { AreaOption, ProjectListItem } from "./projects-types";

export function ProjectsManager({
  initialItems,
  initialTotal,
  areas,
}: {
  initialItems: ProjectListItem[];
  initialTotal: number;
  areas: AreaOption[];
}) {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [statusFilter, setStatusFilter] = useState(ALL_FILTER);
  const [typeFilter, setTypeFilter] = useState(ALL_FILTER);

  const list = usePagedList<ProjectListItem, ApiProject>({
    endpoint: "/api/admin/projects",
    pageSize: PAGE_SIZE,
    filters: { q: debouncedSearch.trim(), status: statusFilter, type: typeFilter },
    initialItems,
    initialTotal,
    mapItem: toProjectListItem,
    loadError: "Failed to load projects",
  });

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectListItem | null>(null);
  const [form, setForm] = useState<ProjectFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const deletion = useConfirmDelete<ProjectListItem>({
    url: (row) => `/api/admin/projects/${row.id}`,
    successMessage: "Project deleted",
    onDeleted: () => void list.fetchPage(list.page),
  });

  const setField = <K extends keyof ProjectFormState>(key: K, value: ProjectFormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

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
      areaId: row.areaId ?? NO_SELECTION,
      completionYear: toInputText(row.completionYear),
      totalUnits: toInputText(row.totalUnits),
      blocks: toInputText(row.blocks),
      floors: toInputText(row.floors),
      maintenanceFee: toInputText(row.maintenanceFee),
      description: row.description,
      facilities: parseList<string>(row.facilities).join(", "),
      address: row.address ?? "",
      latitude: toInputText(row.latitude),
      longitude: toInputText(row.longitude),
      medianPsf: toInputText(row.medianPsf),
      priceFrom: toInputText(row.priceFrom),
      image: row.image ?? "",
      images: parseList<string>(row.images).join("\n"),
      status: row.status,
      verified: row.verified,
    });
    setFormError(null);
    setDialogOpen(true);
  };

  const patchRow = async (id: string, data: Record<string, unknown>, successMessage: string) => {
    try {
      const result = await apiJson<{ item: ApiProject }>(
        `/api/admin/projects/${id}`,
        { method: "PATCH", body: JSON.stringify(data) },
        "Update failed"
      );
      list.setItems((rows) => rows.map((row) => (row.id === id ? toProjectListItem(result.item) : row)));
      toast.success(successMessage);
    } catch (err) {
      toast.error(errorMessage(err, "Update failed"));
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
        areaId: selectionOrNull(form.areaId),
        completionYear: toIntOrNull(form.completionYear),
        totalUnits: toIntOrNull(form.totalUnits),
        blocks: toIntOrNull(form.blocks),
        floors: toIntOrNull(form.floors),
        maintenanceFee: toNumberOrNull(form.maintenanceFee),
        description: form.description.trim(),
        facilities: splitList(form.facilities),
        address: form.address.trim() || null,
        latitude: toNumberOrNull(form.latitude),
        longitude: toNumberOrNull(form.longitude),
        medianPsf: toNumberOrNull(form.medianPsf),
        priceFrom: toNumberOrNull(form.priceFrom),
        image: form.image.trim() || null,
        images: splitList(form.images, "\n"),
        status: form.status,
        verified: form.verified,
      };
      await apiJson(
        editing ? `/api/admin/projects/${editing.id}` : "/api/admin/projects",
        { method: editing ? "PATCH" : "POST", body: JSON.stringify(body) },
        "Save failed"
      );
      toast.success(editing ? "Project updated" : "Project created");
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
      <ProjectsToolbar
        search={search}
        onSearchChange={setSearch}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        typeFilter={typeFilter}
        onTypeFilterChange={setTypeFilter}
        onCreate={openCreate}
      />

      {/* Table */}
      <ProjectsTable
        items={list.items}
        loading={list.loading}
        onEdit={openEdit}
        onToggleVerified={toggleVerified}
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
      <ProjectFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        isEditing={editing !== null}
        form={form}
        setField={setField}
        formError={formError}
        saving={saving}
        areas={areas}
        onSubmit={submit}
      />

      {/* Delete confirmation */}
      <ConfirmDialog
        open={deletion.target !== null}
        onOpenChange={(open) => !open && deletion.setTarget(null)}
        title="Delete this project?"
        description={
          deletion.target
            ? `"${deletion.target.name}" will be permanently removed. Listings and transactions linked to it keep their other data (the project link is cleared).`
            : ""
        }
        pending={deletion.deleting}
        onConfirm={() => void deletion.confirm()}
      />
    </div>
  );
}
