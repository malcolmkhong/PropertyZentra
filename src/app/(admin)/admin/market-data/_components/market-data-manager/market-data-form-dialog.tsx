"use client";

/** Admin market-data create / edit statistics point dialog. */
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
import { FormErrorBanner, FormField } from "@/components/admin/form-field";
import { SCOPE_LABELS, type MarketDataFormState, type MarketDataListItem, type SetMarketDataField } from "./market-data-types";

export function MarketDataFormDialog({
  open,
  onOpenChange,
  editing,
  form,
  setField,
  formError,
  saving,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: MarketDataListItem | null;
  form: MarketDataFormState;
  setField: SetMarketDataField;
  formError: string | null;
  saving: boolean;
  onSubmit: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto scrollbar-thin sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit market data" : "New market data"}</DialogTitle>
          <DialogDescription>
            {editing
              ? "Update this statistics point."
              : "Create a statistics point. Keys are unique by period, scope and scope value."}
          </DialogDescription>
        </DialogHeader>
        <FormErrorBanner message={formError} />
        <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
          <FormField label="Period" required hint="YYYY-MM, e.g. 2025-06">
            <Input value={form.period} onChange={(e) => setField("period", e.target.value)} placeholder="2025-06" />
          </FormField>
          <FormField label="Scope" required>
            <Select value={form.scope} onValueChange={(value) => setField("scope", value)}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(SCOPE_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <div className="sm:col-span-2">
            <FormField
              label="Scope value"
              required
              hint="Malaysia for national, a state name, an area slug (e.g. klcc), or a property type (e.g. CONDOMINIUM)"
            >
              <Input value={form.scopeValue} onChange={(e) => setField("scopeValue", e.target.value)} placeholder="Malaysia" />
            </FormField>
          </div>
          <FormField label="Median price (RM)" required>
            <Input type="number" min="0" value={form.medianPrice} onChange={(e) => setField("medianPrice", e.target.value)} placeholder="580000" />
          </FormField>
          <FormField label="Median psf (RM)" required>
            <Input type="number" min="0" step="any" value={form.medianPsf} onChange={(e) => setField("medianPsf", e.target.value)} placeholder="520" />
          </FormField>
          <FormField label="Volume" required hint="Number of transactions in the period">
            <Input type="number" min="0" value={form.volume} onChange={(e) => setField("volume", e.target.value)} placeholder="1200" />
          </FormField>
          <FormField label="YoY change (%)">
            <Input type="number" step="any" value={form.yoyChange} onChange={(e) => setField("yoyChange", e.target.value)} placeholder="Optional" />
          </FormField>
          <FormField label="Source">
            <Input value={form.source} onChange={(e) => setField("source", e.target.value)} placeholder="NAPIC (sample)" />
          </FormField>
          <div className="flex items-center gap-2 pt-5">
            <Switch id="stat-verified" checked={form.verified} onCheckedChange={(checked) => setField("verified", checked)} />
            <Label htmlFor="stat-verified" className="text-sm">Verified</Label>
          </div>
        </div>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={onSubmit} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {editing ? "Save changes" : "Create market data"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
