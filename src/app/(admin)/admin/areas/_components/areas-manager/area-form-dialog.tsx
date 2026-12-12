"use client";

/** Admin areas manager: create / edit area dialog (identity & location, market figures, amenities). */
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormErrorBanner, FormField, FormSectionTitle } from "@/components/admin/form-field";
import type { AreaFormState, SetAreaField } from "./areas-types";

export function AreaFormDialog({
  open,
  onOpenChange,
  isEditing,
  form,
  setField,
  onNameChange,
  formError,
  saving,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isEditing: boolean;
  form: AreaFormState;
  setField: SetAreaField;
  onNameChange: (value: string) => void;
  formError: string | null;
  saving: boolean;
  onSubmit: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto scrollbar-thin sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{isEditing ? "Edit area" : "New area"}</DialogTitle>
          <DialogDescription>
            {isEditing ? "Update the area guide details, amenities and market figures." : "Create an area guide with location and market figures."}
          </DialogDescription>
        </DialogHeader>
        <FormErrorBanner message={formError} />
        <div className="grid gap-5">
          <div className="grid gap-3">
            <FormSectionTitle>Identity &amp; location</FormSectionTitle>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <FormField label="Name" required>
                <Input value={form.name} onChange={(e) => onNameChange(e.target.value)} placeholder="e.g. Mont Kiara" />
              </FormField>
              <FormField label="Slug" required hint="Auto-suggested from the name; edit if needed">
                <Input value={form.slug} onChange={(e) => setField("slug", e.target.value)} placeholder="mont-kiara" />
              </FormField>
              <FormField label="State" required>
                <Input value={form.state} onChange={(e) => setField("state", e.target.value)} placeholder="Kuala Lumpur" />
              </FormField>
              <FormField label="City" required>
                <Input value={form.city} onChange={(e) => setField("city", e.target.value)} placeholder="Kuala Lumpur" />
              </FormField>
              <FormField label="District">
                <Input value={form.district} onChange={(e) => setField("district", e.target.value)} placeholder="Optional" />
              </FormField>
              <FormField label="Postcode">
                <Input value={form.postcode} onChange={(e) => setField("postcode", e.target.value)} placeholder="Optional" />
              </FormField>
              <FormField label="Latitude" required>
                <Input type="number" step="any" value={form.latitude} onChange={(e) => setField("latitude", e.target.value)} placeholder="3.1693" />
              </FormField>
              <FormField label="Longitude" required>
                <Input type="number" step="any" value={form.longitude} onChange={(e) => setField("longitude", e.target.value)} placeholder="101.6526" />
              </FormField>
            </div>
            <FormField label="Description" required>
              <Textarea rows={4} value={form.description} onChange={(e) => setField("description", e.target.value)} placeholder="Describe the area, its character and who it suits." />
            </FormField>
          </div>

          <div className="grid gap-3">
            <FormSectionTitle>Market figures</FormSectionTitle>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <FormField label="Median price (RM)">
                <Input type="number" min="0" value={form.medianPrice} onChange={(e) => setField("medianPrice", e.target.value)} placeholder="Optional" />
              </FormField>
              <FormField label="Median psf (RM)">
                <Input type="number" min="0" step="any" value={form.medianPsf} onChange={(e) => setField("medianPsf", e.target.value)} placeholder="Optional" />
              </FormField>
              <FormField label="Average rent psf (RM / month)">
                <Input type="number" min="0" step="any" value={form.avgRentPsf} onChange={(e) => setField("avgRentPsf", e.target.value)} placeholder="Optional" />
              </FormField>
              <FormField label="Rental yield (%)">
                <Input type="number" step="any" value={form.rentalYield} onChange={(e) => setField("rentalYield", e.target.value)} placeholder="Optional" />
              </FormField>
              <FormField label="YoY growth (%)">
                <Input type="number" step="any" value={form.yoyGrowth} onChange={(e) => setField("yoyGrowth", e.target.value)} placeholder="Optional" />
              </FormField>
              <FormField label="Volume 12m">
                <Input type="number" min="0" value={form.volume12m} onChange={(e) => setField("volume12m", e.target.value)} placeholder="Optional" />
              </FormField>
              <FormField label="Image URL">
                <Input value={form.image} onChange={(e) => setField("image", e.target.value)} placeholder="https://..." />
              </FormField>
            </div>
          </div>

          <div className="grid gap-3">
            <FormSectionTitle>Amenities</FormSectionTitle>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <FormField label="Transit" hint="One per line: Type | Name | km — e.g. MRT | KLCC Station | 0.4">
                <Textarea rows={3} value={form.transit} onChange={(e) => setField("transit", e.target.value)} />
              </FormField>
              <FormField label="Education" hint="One per line: Name | distanceKm — e.g. SJK (C) Lai Meng | 1.2">
                <Textarea rows={3} value={form.education} onChange={(e) => setField("education", e.target.value)} />
              </FormField>
              <FormField label="Shopping" hint="One per line: Name | distanceKm — e.g. Mid Valley Megamall | 2.5">
                <Textarea rows={3} value={form.shopping} onChange={(e) => setField("shopping", e.target.value)} />
              </FormField>
              <FormField label="Healthcare" hint="One per line: Name | distanceKm — e.g. Gleneagles KL | 3.1">
                <Textarea rows={3} value={form.healthcare} onChange={(e) => setField("healthcare", e.target.value)} />
              </FormField>
              <FormField label="Groceries" hint="One per line: Name | distanceKm — e.g. Jaya Grocer | 0.8">
                <Textarea rows={3} value={form.groceries} onChange={(e) => setField("groceries", e.target.value)} />
              </FormField>
              <FormField label="Parks" hint="One per line: Name | distanceKm — e.g. KLCC Park | 0.5">
                <Textarea rows={3} value={form.parks} onChange={(e) => setField("parks", e.target.value)} />
              </FormField>
            </div>
          </div>
        </div>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={onSubmit} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {isEditing ? "Save changes" : "Create area"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
