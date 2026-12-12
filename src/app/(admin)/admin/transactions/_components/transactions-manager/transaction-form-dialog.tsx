"use client";

/** Admin "New transaction" dialog: subsale record fields with a live computed-psf preview. */
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
import { AreaSelect } from "@/components/admin/area-select";
import { FormErrorBanner, FormField, FormSectionTitle } from "@/components/admin/form-field";
import { formatPsf, NO_SELECTION, PROPERTY_TYPE_LABELS, TENURE_LABELS, toNumberOrNull } from "@/lib/core/format";
import type { AreaOption, SetTransactionField, TransactionFormState } from "./transactions-types";

export function TransactionFormDialog({
  open,
  onOpenChange,
  form,
  setField,
  formError,
  saving,
  onSubmit,
  areas,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  form: TransactionFormState;
  setField: SetTransactionField;
  formError: string | null;
  saving: boolean;
  onSubmit: () => void;
  areas: AreaOption[];
}) {
  const price = toNumberOrNull(form.price);
  const size = toNumberOrNull(form.size);
  const psfPreview = price !== null && size !== null && size > 0 ? formatPsf(price / size) : "—";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto scrollbar-thin sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New transaction</DialogTitle>
          <DialogDescription>
            Record a subsale transaction. Psf is computed automatically from price and size.
          </DialogDescription>
        </DialogHeader>
        <FormErrorBanner message={formError} />
        <div className="grid gap-5">
          <div className="grid gap-3">
            <FormSectionTitle>Transaction</FormSectionTitle>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <FormField label="Date" required>
                <Input type="date" value={form.date} onChange={(e) => setField("date", e.target.value)} />
              </FormField>
              <FormField label="Property type">
                <Select value={form.propertyType} onValueChange={(value) => setField("propertyType", value)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(PROPERTY_TYPE_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Price (RM)" required>
                <Input type="number" min="0" value={form.price} onChange={(e) => setField("price", e.target.value)} placeholder="560000" />
              </FormField>
              <FormField label="Size (sqft)" required>
                <Input type="number" min="1" value={form.size} onChange={(e) => setField("size", e.target.value)} placeholder="950" />
              </FormField>
              <FormField label="Computed psf">
                <div className="flex h-9 items-center rounded-md border bg-muted px-3 text-sm text-muted-foreground" aria-live="polite">
                  {psfPreview}
                </div>
              </FormField>
              <FormField label="Tenure">
                <Select value={form.tenure} onValueChange={(value) => setField("tenure", value)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_SELECTION}>Not specified</SelectItem>
                    {Object.entries(TENURE_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Bedrooms">
                <Input type="number" min="0" value={form.bedrooms} onChange={(e) => setField("bedrooms", e.target.value)} placeholder="Optional" />
              </FormField>
              <FormField label="Area">
                <AreaSelect value={form.areaId} onValueChange={(areaId) => setField("areaId", areaId)} areas={areas} />
              </FormField>
              <FormField label="Project name">
                <Input value={form.projectName} onChange={(e) => setField("projectName", e.target.value)} placeholder="e.g. The Troika" />
              </FormField>
              <FormField label="Address">
                <Input value={form.address} onChange={(e) => setField("address", e.target.value)} placeholder="Optional" />
              </FormField>
              <FormField label="State">
                <Input value={form.state} onChange={(e) => setField("state", e.target.value)} placeholder="e.g. Kuala Lumpur" />
              </FormField>
              <FormField label="Source">
                <Input value={form.source} onChange={(e) => setField("source", e.target.value)} placeholder="NAPIC (sample)" />
              </FormField>
              <div className="flex items-center gap-2 pt-5">
                <Switch id="tx-sample" checked={form.isSample} onCheckedChange={(checked) => setField("isSample", checked)} />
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
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={onSubmit} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Record transaction
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
