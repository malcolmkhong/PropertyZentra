"use client";

/** Admin market-data manager: list state, debounced filters, fetching and CRUD actions; composes toolbar, table and dialogs. */
import { useState } from "react";
import { toast } from "sonner";
import { TablePagination } from "@/components/admin/table-pagination";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useConfirmDelete } from "@/hooks/use-confirm-delete";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { usePagedList } from "@/hooks/use-paged-list";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { ALL_FILTER, labelize, toInputText, toIntOrNull, toNumberOrNull } from "@/lib/core/format";
import { EMPTY_FORM, PAGE_SIZE, type MarketDataFormState, type MarketDataListItem } from "./market-data-types";
import { MarketDataToolbar } from "./market-data-toolbar";
import { MarketDataTable } from "./market-data-table";
import { MarketDataFormDialog } from "./market-data-form-dialog";

export type { MarketDataListItem } from "./market-data-types";

export function MarketDataManager({
  initialItems,
  initialTotal,
}: {
  initialItems: MarketDataListItem[];
  initialTotal: number;
}) {
  const [scopeFilter, setScopeFilter] = useState(ALL_FILTER);
  const [scopeValueFilter, setScopeValueFilter] = useState("");
  const debouncedScopeValue = useDebouncedValue(scopeValueFilter);
  const [periodFilter, setPeriodFilter] = useState("");
  const debouncedPeriod = useDebouncedValue(periodFilter);

  const list = usePagedList<MarketDataListItem>({
    endpoint: "/api/admin/market-data",
    pageSize: PAGE_SIZE,
    filters: { scope: scopeFilter, scopeValue: debouncedScopeValue.trim(), period: debouncedPeriod.trim() },
    initialItems,
    initialTotal,
    loadError: "Failed to load market data",
  });

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<MarketDataListItem | null>(null);
  const [form, setForm] = useState<MarketDataFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const deletion = useConfirmDelete<MarketDataListItem>({
    url: (row) => `/api/admin/market-data/${row.id}`,
    successMessage: "Market data deleted",
    onDeleted: () => void list.fetchPage(list.page),
  });

  const setField = <K extends keyof MarketDataFormState>(key: K, value: MarketDataFormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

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
      medianPrice: toInputText(row.medianPrice),
      medianPsf: toInputText(row.medianPsf),
      volume: toInputText(row.volume),
      yoyChange: toInputText(row.yoyChange),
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
    if (toNumberOrNull(form.medianPrice) === null) missing.push("Median price");
    if (toNumberOrNull(form.medianPsf) === null) missing.push("Median psf");
    if (toNumberOrNull(form.volume) === null) missing.push("Volume");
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
        medianPrice: toNumberOrNull(form.medianPrice),
        medianPsf: toNumberOrNull(form.medianPsf),
        volume: toIntOrNull(form.volume),
        yoyChange: toNumberOrNull(form.yoyChange),
        source: form.source.trim() || "NAPIC (sample)",
        verified: form.verified,
      };
      const result = await apiJson<{ upserted?: boolean }>(
        editing ? `/api/admin/market-data/${editing.id}` : "/api/admin/market-data",
        { method: editing ? "PATCH" : "POST", body: JSON.stringify(body) },
        "Save failed"
      );
      toast.success(editing ? "Market data updated" : result.upserted ? "Existing point overwritten" : "Market data created");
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
      <MarketDataToolbar
        scopeFilter={scopeFilter}
        onScopeFilterChange={setScopeFilter}
        scopeValueFilter={scopeValueFilter}
        onScopeValueFilterChange={setScopeValueFilter}
        periodFilter={periodFilter}
        onPeriodFilterChange={setPeriodFilter}
        onCreate={openCreate}
      />

      {/* Table */}
      <MarketDataTable items={list.items} loading={list.loading} onEdit={openEdit} onDelete={deletion.setTarget} />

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
      <MarketDataFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editing={editing}
        form={form}
        setField={setField}
        formError={formError}
        saving={saving}
        onSubmit={submit}
      />

      {/* Delete confirmation */}
      <ConfirmDialog
        open={deletion.target !== null}
        onOpenChange={(open) => !open && deletion.setTarget(null)}
        title="Delete this market data point?"
        description={
          deletion.target
            ? `The ${deletion.target.period} ${labelize(deletion.target.scope)} point for "${deletion.target.scopeValue}" will be permanently removed.`
            : ""
        }
        pending={deletion.deleting}
        onConfirm={() => void deletion.confirm()}
      />
    </div>
  );
}
