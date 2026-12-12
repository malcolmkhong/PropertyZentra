"use client";

/** Admin property create / edit dialog: basics, location, media & features and publishing sections. */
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
import { labelize, NO_SELECTION, PROPERTY_TYPE_LABELS, STATUS_LABELS, TENURE_LABELS } from "@/lib/core/format";
import {
  LISTING_TYPE_LABELS,
  type AgentOption,
  type AreaOption,
  type ProjectOption,
  type PropertyFormState,
  type PropertyListItem,
  type SetPropertyField,
} from "./properties-types";

export function PropertyFormDialog({
  open,
  onOpenChange,
  editing,
  form,
  setField,
  formError,
  saving,
  onSubmit,
  areas,
  agents,
  projects,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: PropertyListItem | null;
  form: PropertyFormState;
  setField: SetPropertyField;
  formError: string | null;
  saving: boolean;
  onSubmit: () => void;
  areas: AreaOption[];
  agents: AgentOption[];
  projects: ProjectOption[];
}) {
  const projectsInArea = form.areaId !== NO_SELECTION ? projects.filter((project) => project.areaId === form.areaId) : projects;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto scrollbar-thin sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit property" : "New property"}</DialogTitle>
          <DialogDescription>
            {editing ? "Update the listing details and publishing state." : "Create a new listing. The URL slug is generated from the title."}
          </DialogDescription>
        </DialogHeader>
        <FormErrorBanner message={formError} />
        <div className="grid gap-5">
          <div className="grid gap-3">
            <FormSectionTitle>Basics</FormSectionTitle>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <FormField label="Title" required>
                <Input value={form.title} onChange={(e) => setField("title", e.target.value)} placeholder="e.g. Renovated 3R2B condo near KLCC" />
              </FormField>
              <FormField label="Listing type" required>
                <Select value={form.listingType} onValueChange={(value) => setField("listingType", value)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(LISTING_TYPE_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Property type" required>
                <Select value={form.propertyType} onValueChange={(value) => setField("propertyType", value)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(PROPERTY_TYPE_LABELS).map(([value, label]) => (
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
              <FormField label="Price (RM)" required>
                <Input type="number" min="0" value={form.price} onChange={(e) => setField("price", e.target.value)} placeholder="650000" />
              </FormField>
              <FormField label="Original price (RM)" hint="Previous asking price, for price-reduction tracking">
                <Input type="number" min="0" value={form.originalPrice} onChange={(e) => setField("originalPrice", e.target.value)} placeholder="Optional" />
              </FormField>
              <FormField label="Bedrooms" required>
                <Input type="number" min="0" value={form.bedrooms} onChange={(e) => setField("bedrooms", e.target.value)} placeholder="3" />
              </FormField>
              <FormField label="Bathrooms" required>
                <Input type="number" min="0" value={form.bathrooms} onChange={(e) => setField("bathrooms", e.target.value)} placeholder="2" />
              </FormField>
              <FormField label="Car parks" required>
                <Input type="number" min="0" value={form.carParks} onChange={(e) => setField("carParks", e.target.value)} placeholder="1" />
              </FormField>
              <FormField label="Built-up (sqft)" required>
                <Input type="number" min="1" value={form.builtUp} onChange={(e) => setField("builtUp", e.target.value)} placeholder="1050" />
              </FormField>
              <FormField label="Land area (sqft)" hint="For landed properties">
                <Input type="number" min="0" value={form.landArea} onChange={(e) => setField("landArea", e.target.value)} placeholder="Optional" />
              </FormField>
              <FormField label="Maintenance fee (RM / month)">
                <Input type="number" min="0" value={form.maintenanceFee} onChange={(e) => setField("maintenanceFee", e.target.value)} placeholder="Optional" />
              </FormField>
              <FormField label="Floor">
                <Input type="number" min="0" value={form.floor} onChange={(e) => setField("floor", e.target.value)} placeholder="Optional" />
              </FormField>
              <FormField label="Total floors">
                <Input type="number" min="0" value={form.totalFloors} onChange={(e) => setField("totalFloors", e.target.value)} placeholder="Optional" />
              </FormField>
              <FormField label="Furnishing">
                <Select value={form.furnish} onValueChange={(value) => setField("furnish", value)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_SELECTION}>Not specified</SelectItem>
                    {["FULLY_FURNISHED", "PARTLY_FURNISHED", "UNFURNISHED"].map((option) => (
                      <SelectItem key={option} value={option}>{labelize(option)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Condition">
                <Select value={form.condition} onValueChange={(value) => setField("condition", value)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_SELECTION}>Not specified</SelectItem>
                    {["RENOVATED", "WELL_MAINTAINED", "NEEDS_REFURBISHMENT", "ORIGINAL"].map((option) => (
                      <SelectItem key={option} value={option}>{labelize(option)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Occupancy">
                <Select value={form.occupancy} onValueChange={(value) => setField("occupancy", value)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_SELECTION}>Not specified</SelectItem>
                    {["VACANT", "OWNER_OCCUPIED", "TENANT_OCCUPIED"].map((option) => (
                      <SelectItem key={option} value={option}>{labelize(option)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Facing">
                <Input value={form.facing} onChange={(e) => setField("facing", e.target.value)} placeholder="e.g. North" />
              </FormField>
            </div>
            <FormField label="Description" required>
              <Textarea rows={4} value={form.description} onChange={(e) => setField("description", e.target.value)} placeholder="Describe the unit, condition, nearby amenities and selling points." />
            </FormField>
          </div>

          <div className="grid gap-3">
            <FormSectionTitle>Location</FormSectionTitle>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <FormField label="Area">
                <AreaSelect value={form.areaId} onValueChange={(areaId) => setField("areaId", areaId)} areas={areas} />
              </FormField>
              <FormField label="Project" hint="Filtered by the selected area">
                <Select value={form.projectId} onValueChange={(value) => setField("projectId", value)}>
                  <SelectTrigger className="w-full"><SelectValue placeholder="Select project" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_SELECTION}>No project</SelectItem>
                    {projectsInArea.map((project) => (
                      <SelectItem key={project.id} value={project.id}>{project.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Address" required>
                <Input value={form.address} onChange={(e) => setField("address", e.target.value)} placeholder="Unit, street, building" />
              </FormField>
              <FormField label="Postcode">
                <Input value={form.postcode} onChange={(e) => setField("postcode", e.target.value)} placeholder="50450" />
              </FormField>
              <FormField label="City">
                <Input value={form.city} onChange={(e) => setField("city", e.target.value)} placeholder="Kuala Lumpur" />
              </FormField>
              <FormField label="State">
                <Input value={form.state} onChange={(e) => setField("state", e.target.value)} placeholder="Kuala Lumpur" />
              </FormField>
              <FormField label="Latitude">
                <Input type="number" step="any" value={form.latitude} onChange={(e) => setField("latitude", e.target.value)} placeholder="3.158" />
              </FormField>
              <FormField label="Longitude">
                <Input type="number" step="any" value={form.longitude} onChange={(e) => setField("longitude", e.target.value)} placeholder="101.711" />
              </FormField>
            </div>
          </div>

          <div className="grid gap-3">
            <FormSectionTitle>Media &amp; features</FormSectionTitle>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <FormField label="Images" hint="One image URL per line">
                <Textarea rows={3} value={form.images} onChange={(e) => setField("images", e.target.value)} placeholder={"https://example.com/photo-1.jpg\nhttps://example.com/photo-2.jpg"} />
              </FormField>
              <FormField label="Facilities" hint="Comma-separated, e.g. Swimming Pool, Gym, 24-hour Security">
                <Textarea rows={3} value={form.facilities} onChange={(e) => setField("facilities", e.target.value)} placeholder="Swimming Pool, Gym, 24-hour Security" />
              </FormField>
            </div>
          </div>

          <div className="grid gap-3">
            <FormSectionTitle>Publishing</FormSectionTitle>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <FormField label="Agent">
                <Select value={form.agentId} onValueChange={(value) => setField("agentId", value)}>
                  <SelectTrigger className="w-full"><SelectValue placeholder="Select agent" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_SELECTION}>No agent</SelectItem>
                    {agents.map((agent) => (
                      <SelectItem key={agent.id} value={agent.id}>{agent.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Status">
                <Select value={form.status} onValueChange={(value) => setField("status", value)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(STATUS_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Verification">
                <Select value={form.verification} onValueChange={(value) => setField("verification", value)}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["VERIFIED", "AGENT_SUBMITTED", "UNVERIFIED"].map((option) => (
                      <SelectItem key={option} value={option}>{labelize(option)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <div className="flex items-center gap-2 pt-5">
                <Switch id="prop-featured" checked={form.featured} onCheckedChange={(checked) => setField("featured", checked)} />
                <Label htmlFor="prop-featured" className="text-sm">Featured listing</Label>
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
            {editing ? "Save changes" : "Create property"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
