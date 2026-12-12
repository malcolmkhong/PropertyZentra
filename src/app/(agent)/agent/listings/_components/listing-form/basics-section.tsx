"use client";

/** Listing form — basics section. */
import type { ListingFormValues, SetField } from "./listing-options";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { labelize, NO_SELECTION } from "@/lib/core/format";
import { PROPERTY_TYPES, type AreaOption, type ProjectOption } from "./listing-options";

/** Title, description, listing / property type, price, area and project. */
export function BasicsSection({ values, setField, areas, projects }: { values: ListingFormValues; setField: SetField; areas: AreaOption[]; projects: ProjectOption[] }) {
  return (
    <section className="rounded-lg border bg-card p-5" aria-labelledby="basics-h">
      <h3 id="basics-h" className="font-serif text-base font-semibold">Listing basics</h3>
      <div className="mt-4 grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="title">Listing title *</Label>
          <Input
            id="title"
            required
            minLength={10}
            maxLength={140}
            value={values.title}
            onChange={(event) => setField("title", event.target.value)}
            placeholder="e.g. Bright 3R2B condominium next to MRT station"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="description">Description *</Label>
          <Textarea
            id="description"
            required
            minLength={30}
            maxLength={8000}
            rows={6}
            value={values.description}
            onChange={(event) => setField("description", event.target.value)}
            placeholder="Describe the unit, condition, nearby amenities and why it is a good deal (min. 30 characters)."
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="listingType">Listing type *</Label>
            <Select value={values.listingType} onValueChange={(value) => setField("listingType", value)}>
              <SelectTrigger id="listingType"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="SALE">For sale</SelectItem>
                <SelectItem value="RENT">For rent</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="propertyType">Property type *</Label>
            <Select value={values.propertyType} onValueChange={(value) => setField("propertyType", value)}>
              <SelectTrigger id="propertyType"><SelectValue /></SelectTrigger>
              <SelectContent>
                {PROPERTY_TYPES.map((option) => (
                  <SelectItem key={option} value={option}>{labelize(option)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="price">{values.listingType === "RENT" ? "Monthly rent (RM) *" : "Asking price (RM) *"}</Label>
            <Input
              id="price"
              required
              type="number"
              min="1"
              step="0.01"
              value={values.price}
              onChange={(event) => setField("price", event.target.value)}
              placeholder="e.g. 650000"
            />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="areaId">Area</Label>
            <Select value={values.areaId || NO_SELECTION} onValueChange={(value) => setField("areaId", value === NO_SELECTION ? "" : value)}>
              <SelectTrigger id="areaId"><SelectValue placeholder="Select an area" /></SelectTrigger>
              <SelectContent className="max-h-72">
                <SelectItem value={NO_SELECTION}>No specific area</SelectItem>
                {areas.map((area) => (
                  <SelectItem key={area.id} value={area.id}>{area.name} — {area.state}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="projectId">Project / building (optional)</Label>
            <Select value={values.projectId || NO_SELECTION} onValueChange={(value) => setField("projectId", value === NO_SELECTION ? "" : value)}>
              <SelectTrigger id="projectId"><SelectValue placeholder="Select a project" /></SelectTrigger>
              <SelectContent className="max-h-72">
                <SelectItem value={NO_SELECTION}>Not a project listing</SelectItem>
                {projects.map((project) => (
                  <SelectItem key={project.id} value={project.id}>{project.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>
    </section>
  );
}
