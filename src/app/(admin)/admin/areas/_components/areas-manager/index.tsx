"use client";

/** Admin areas manager: list state, filters, pagination and create / edit / delete flows. */
import { useState } from "react";
import { toast } from "sonner";
import { TablePagination } from "@/components/admin/table-pagination";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useConfirmDelete } from "@/hooks/use-confirm-delete";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { usePagedList } from "@/hooks/use-paged-list";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { ALL_FILTER, slugify, toInputText, toIntOrNull, toNumberOrNull } from "@/lib/core/format";
import {
  amenitiesToText,
  EMPTY_FORM,
  PAGE_SIZE,
  parseAmenityLines,
  parseTransitLines,
  toAreaListItem,
  transitToText,
  type ApiArea,
  type AreaListItem,
  type AreaFormState,
} from "./areas-types";
import { AreasToolbar } from "./areas-toolbar";
import { AreasTable } from "./areas-table";
import { AreaFormDialog } from "./area-form-dialog";

export type { AreaListItem } from "./areas-types";

export function AreasManager({
  initialItems,
  initialTotal,
  states,
}: {
  initialItems: AreaListItem[];
  initialTotal: number;
  states: string[];
}) {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [stateFilter, setStateFilter] = useState(ALL_FILTER);

  const list = usePagedList<AreaListItem, ApiArea>({
    endpoint: "/api/admin/areas",
    pageSize: PAGE_SIZE,
    filters: { q: debouncedSearch.trim(), state: stateFilter },
    initialItems,
    initialTotal,
    mapItem: toAreaListItem,
    loadError: "Failed to load areas",
  });

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<AreaListItem | null>(null);
  const [form, setForm] = useState<AreaFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const deletion = useConfirmDelete<AreaListItem>({
    url: (row) => `/api/admin/areas/${row.id}`,
    successMessage: "Area deleted",
    onDeleted: () => void list.fetchPage(list.page),
  });

  const setField = <K extends keyof AreaFormState>(key: K, value: AreaFormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  /** Auto-suggest the slug from the name until the slug is edited manually. */
  const changeNameAndSuggestSlug = (value: string) => {
    setForm((current) => {
      const previousAutoSlug = slugify(current.name);
      const slugIsAuto = current.slug === "" || current.slug === previousAutoSlug;
      return { ...current, name: value, slug: slugIsAuto ? slugify(value) : current.slug };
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
      medianPrice: toInputText(row.medianPrice),
      medianPsf: toInputText(row.medianPsf),
      avgRentPsf: toInputText(row.avgRentPsf),
      rentalYield: toInputText(row.rentalYield),
      yoyGrowth: toInputText(row.yoyGrowth),
      volume12m: toInputText(row.volume12m),
      image: row.image ?? "",
      transit: transitToText(row.transit),
      education: amenitiesToText(row.education),
      shopping: amenitiesToText(row.shopping),
      healthcare: amenitiesToText(row.healthcare),
      groceries: amenitiesToText(row.groceries),
      parks: amenitiesToText(row.parks),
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
    if (toNumberOrNull(form.latitude) === null) missing.push("Latitude");
    if (toNumberOrNull(form.longitude) === null) missing.push("Longitude");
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
        latitude: toNumberOrNull(form.latitude),
        longitude: toNumberOrNull(form.longitude),
        medianPrice: toNumberOrNull(form.medianPrice),
        medianPsf: toNumberOrNull(form.medianPsf),
        avgRentPsf: toNumberOrNull(form.avgRentPsf),
        rentalYield: toNumberOrNull(form.rentalYield),
        yoyGrowth: toNumberOrNull(form.yoyGrowth),
        volume12m: toIntOrNull(form.volume12m),
        image: form.image.trim() || null,
        transit: parseTransitLines(form.transit),
        education: parseAmenityLines(form.education),
        shopping: parseAmenityLines(form.shopping),
        healthcare: parseAmenityLines(form.healthcare),
        groceries: parseAmenityLines(form.groceries),
        parks: parseAmenityLines(form.parks),
      };
      await apiJson(
        editing ? `/api/admin/areas/${editing.id}` : "/api/admin/areas",
        { method: editing ? "PATCH" : "POST", body: JSON.stringify(body) },
        "Save failed"
      );
      toast.success(editing ? "Area updated" : "Area created");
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
      <AreasToolbar
        search={search}
        onSearchChange={setSearch}
        stateFilter={stateFilter}
        onStateFilterChange={setStateFilter}
        states={states}
        onCreate={openCreate}
      />

      {/* Table */}
      <AreasTable items={list.items} loading={list.loading} onEdit={openEdit} onDelete={deletion.setTarget} />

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
      <AreaFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        isEditing={editing !== null}
        form={form}
        setField={setField}
        onNameChange={changeNameAndSuggestSlug}
        formError={formError}
        saving={saving}
        onSubmit={submit}
      />

      {/* Delete confirmation */}
      <ConfirmDialog
        open={deletion.target !== null}
        onOpenChange={(open) => !open && deletion.setTarget(null)}
        title="Delete this area?"
        description={
          deletion.target
            ? `"${deletion.target.name}" will be permanently removed along with its saved-by users and price alerts. Listings, projects and transactions keep their other data (the area link is cleared).`
            : ""
        }
        pending={deletion.deleting}
        onConfirm={() => void deletion.confirm()}
      />
    </div>
  );
}
