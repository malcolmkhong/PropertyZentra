"use client";

/** Admin projects manager: create / edit project dialog (identity, building and publishing sections). */
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { labelize, TENURE_LABELS } from "@/lib/core/format";
import { PROJECT_STATUSES, PROJECT_TYPE_LABELS, type AreaOption, type ProjectFormState, type SetProjectField } from "./projects-types";

export function ProjectFormDialog({
  open,
  onOpenChange,
  isEditing,
  form,
  setField,
  formError,
  saving,
  areas,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isEditing: boolean;
  form: ProjectFormState;
  setField: SetProjectField;
  formError: string | null;
  saving: boolean;
  areas: AreaOption[];
  onSubmit: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto scrollbar-thin sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{isEditing ? "Edit project" : "New project"}</DialogTitle>
          <DialogDescription>
            {isEditing ? "Update the project details." : "Create a development. The URL slug is generated from the name."}
          </DialogDescription>
        </DialogHeader>
        <FormErrorBanner message={formError} />
        <div className="grid gap-5">
          <div className="grid gap-3">
            <FormSectionTitle>Identity</FormSectionTitle>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <FormField label="Name" required>
                <Input value={form.name} onChange={(e) => setField("name", e.target.value)} placeholder="e.g. Setia Sky Residences" />
              </FormField>
              <FormField label="Developer" required>
                <Input value={form.developer} onChange={(e) => setField("developer", e.target.value)} placeholder="e.g. S P Setia" />
              </FormField>
              <FormField label="Type">
                <Select value={form.type} onValueChange={(value) => setField("type", value)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(PROJECT_TYPE_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Tenure">
                <Select value={form.tenure} onValueChange={(value) => setField("tenure", value)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(TENURE_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Area">
                <AreaSelect value={form.areaId} onValueChange={(areaId) => setField("areaId", areaId)} areas={areas} />
              </FormField>
              <FormField label="Address">
                <Input value={form.address} onChange={(e) => setField("address", e.target.value)} placeholder="Jalan..." />
              </FormField>
            </div>
          </div>

          <div className="grid gap-3">
            <FormSectionTitle>Building</FormSectionTitle>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <FormField label="Completion year">
                <Input type="number" min="1900" max="2100" value={form.completionYear} onChange={(e) => setField("completionYear", e.target.value)} placeholder="e.g. 2019" />
              </FormField>
              <FormField label="Total units">
                <Input type="number" min="0" value={form.totalUnits} onChange={(e) => setField("totalUnits", e.target.value)} placeholder="e.g. 420" />
              </FormField>
              <FormField label="Blocks">
                <Input type="number" min="0" value={form.blocks} onChange={(e) => setField("blocks", e.target.value)} placeholder="e.g. 2" />
              </FormField>
              <FormField label="Floors">
                <Input type="number" min="0" value={form.floors} onChange={(e) => setField("floors", e.target.value)} placeholder="e.g. 42" />
              </FormField>
              <FormField label="Maintenance fee (RM psf / month)">
                <Input type="number" min="0" step="any" value={form.maintenanceFee} onChange={(e) => setField("maintenanceFee", e.target.value)} placeholder="e.g. 0.35" />
              </FormField>
              <FormField label="Price from (RM)">
                <Input type="number" min="0" value={form.priceFrom} onChange={(e) => setField("priceFrom", e.target.value)} placeholder="e.g. 480000" />
              </FormField>
              <FormField label="Median psf (RM)">
                <Input type="number" min="0" step="any" value={form.medianPsf} onChange={(e) => setField("medianPsf", e.target.value)} placeholder="e.g. 820" />
              </FormField>
              <FormField label="Latitude">
                <Input type="number" step="any" value={form.latitude} onChange={(e) => setField("latitude", e.target.value)} placeholder="3.158" />
              </FormField>
              <FormField label="Longitude">
                <Input type="number" step="any" value={form.longitude} onChange={(e) => setField("longitude", e.target.value)} placeholder="101.711" />
              </FormField>
            </div>
            <FormField label="Description" required>
              <Textarea rows={4} value={form.description} onChange={(e) => setField("description", e.target.value)} placeholder="Describe the development, its highlights and location advantages." />
            </FormField>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <FormField label="Facilities" hint="Comma-separated, e.g. Swimming Pool, Gym, Playground">
                <Textarea rows={3} value={form.facilities} onChange={(e) => setField("facilities", e.target.value)} placeholder="Swimming Pool, Gym, Playground" />
              </FormField>
              <FormField label="Images" hint="One image URL per line">
                <Textarea rows={3} value={form.images} onChange={(e) => setField("images", e.target.value)} placeholder={"https://example.com/photo-1.jpg\nhttps://example.com/photo-2.jpg"} />
              </FormField>
              <FormField label="Cover image URL" hint="Used as the primary thumbnail">
                <Input value={form.image} onChange={(e) => setField("image", e.target.value)} placeholder="https://..." />
              </FormField>
            </div>
          </div>

          <div className="grid gap-3">
            <FormSectionTitle>Publishing</FormSectionTitle>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <FormField label="Status">
                <Select value={form.status} onValueChange={(value) => setField("status", value)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PROJECT_STATUSES.map((status) => (
                      <SelectItem key={status} value={status}>{labelize(status)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <div className="flex items-center gap-2 pt-5">
                <Switch id="proj-verified" checked={form.verified} onCheckedChange={(checked) => setField("verified", checked)} />
                <Label htmlFor="proj-verified" className="text-sm">Verified project</Label>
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
            {isEditing ? "Save changes" : "Create project"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
