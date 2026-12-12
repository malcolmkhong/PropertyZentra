"use client";

/** Listing form — property details section. */
import type { ListingFormValues, SetField } from "./listing-options";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { labelize, NO_SELECTION } from "@/lib/core/format";
import { TENURES, FURNISH, CONDITIONS, OCCUPANCY, STATES } from "./listing-options";

/** Address, size, layout, tenure, furnishing, condition and other unit details. */
export function DetailsSection({ values, setField }: { values: ListingFormValues; setField: SetField }) {
  return (
    <section className="rounded-lg border bg-card p-5" aria-labelledby="details-h">
      <h3 id="details-h" className="font-serif text-base font-semibold">Property details</h3>
      <div className="mt-4 grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="address">Address *</Label>
          <Input
            id="address"
            required
            minLength={5}
            maxLength={300}
            value={values.address}
            onChange={(event) => setField("address", event.target.value)}
            placeholder="Street address"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="postcode">Postcode</Label>
            <Input id="postcode" value={values.postcode} onChange={(event) => setField("postcode", event.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="city">City</Label>
            <Input id="city" value={values.city} onChange={(event) => setField("city", event.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="state">State</Label>
            <Select value={values.state || NO_SELECTION} onValueChange={(value) => setField("state", value === NO_SELECTION ? "" : value)}>
              <SelectTrigger id="state"><SelectValue placeholder="Select state" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_SELECTION}>Not specified</SelectItem>
                {STATES.map((state) => (
                  <SelectItem key={state} value={state}>{state}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-4">
          <div className="grid gap-2">
            <Label htmlFor="bedrooms">Bedrooms *</Label>
            <Input id="bedrooms" required type="number" min="0" max="30" value={values.bedrooms} onChange={(event) => setField("bedrooms", event.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="bathrooms">Bathrooms *</Label>
            <Input id="bathrooms" required type="number" min="0" max="30" value={values.bathrooms} onChange={(event) => setField("bathrooms", event.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="carParks">Car parks *</Label>
            <Input id="carParks" required type="number" min="0" max="30" value={values.carParks} onChange={(event) => setField("carParks", event.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="builtUp">Built-up (sqft) *</Label>
            <Input id="builtUp" required type="number" min="1" value={values.builtUp} onChange={(event) => setField("builtUp", event.target.value)} />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-4">
          <div className="grid gap-2">
            <Label htmlFor="landArea">Land area (sqft)</Label>
            <Input id="landArea" type="number" min="0" value={values.landArea} onChange={(event) => setField("landArea", event.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="floor">Floor</Label>
            <Input id="floor" type="number" min="0" value={values.floor} onChange={(event) => setField("floor", event.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="totalFloors">Total floors</Label>
            <Input id="totalFloors" type="number" min="0" value={values.totalFloors} onChange={(event) => setField("totalFloors", event.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="maintenanceFee">Maintenance fee (RM/mth)</Label>
            <Input id="maintenanceFee" type="number" min="0" step="0.01" value={values.maintenanceFee} onChange={(event) => setField("maintenanceFee", event.target.value)} />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
          <div className="grid gap-2">
            <Label htmlFor="tenure">Tenure *</Label>
            <Select value={values.tenure} onValueChange={(value) => setField("tenure", value)}>
              <SelectTrigger id="tenure"><SelectValue /></SelectTrigger>
              <SelectContent>
                {TENURES.map((option) => (
                  <SelectItem key={option} value={option}>{labelize(option)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="furnish">Furnishing</Label>
            <Select value={values.furnish || NO_SELECTION} onValueChange={(value) => setField("furnish", value === NO_SELECTION ? "" : value)}>
              <SelectTrigger id="furnish"><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_SELECTION}>Not specified</SelectItem>
                {FURNISH.map((option) => (
                  <SelectItem key={option} value={option}>{labelize(option)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="condition">Condition</Label>
            <Select value={values.condition || NO_SELECTION} onValueChange={(value) => setField("condition", value === NO_SELECTION ? "" : value)}>
              <SelectTrigger id="condition"><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_SELECTION}>Not specified</SelectItem>
                {CONDITIONS.map((option) => (
                  <SelectItem key={option} value={option}>{labelize(option)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="occupancy">Occupancy</Label>
            <Select value={values.occupancy || NO_SELECTION} onValueChange={(value) => setField("occupancy", value === NO_SELECTION ? "" : value)}>
              <SelectTrigger id="occupancy"><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_SELECTION}>Not specified</SelectItem>
                {OCCUPANCY.map((option) => (
                  <SelectItem key={option} value={option}>{labelize(option)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="facing">Facing</Label>
            <Input id="facing" value={values.facing} onChange={(event) => setField("facing", event.target.value)} placeholder="e.g. North" />
          </div>
        </div>
      </div>
    </section>
  );
}
