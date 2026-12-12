"use client";

/** Listing form — facilities and contact section. */
import type { ListingFormValues, SetField } from "./listing-options";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { X } from "lucide-react";
import { FACILITY_OPTIONS } from "./listing-options";

/** Facilities picker and the contact details shown on the listing. */
export function ExtrasSection({ values, setField, onFacilitiesChange }: {
  values: ListingFormValues;
  setField: SetField;
  onFacilitiesChange: (update: (facilities: string[]) => string[]) => void;
}) {
  const [facilityInput, setFacilityInput] = useState("");

  function addFacility(name: string) {
    const facility = name.trim();
    if (!facility || values.facilities.includes(facility) || values.facilities.length >= 24) return;
    onFacilitiesChange((facilities) => [...facilities, facility]);
    setFacilityInput("");
  }

  return (
    <section className="rounded-lg border bg-card p-5" aria-labelledby="extras-h">
      <h3 id="extras-h" className="font-serif text-base font-semibold">Facilities &amp; contact shown on the listing</h3>
      <div className="mt-4 grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="facilities">Facilities</Label>
          <div className="flex flex-wrap gap-1.5" aria-label="Selected facilities">
            {values.facilities.map((facility) => (
              <span key={facility} className="inline-flex items-center gap-1 rounded-full bg-bronze-50 px-2.5 py-1 text-xs font-medium text-bronze-dark">
                {facility}
                <button type="button" onClick={() => onFacilitiesChange((facilities) => facilities.filter((item) => item !== facility))} aria-label={`Remove ${facility}`}>
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            {values.facilities.length === 0 && <span className="text-xs text-muted-foreground">No facilities selected yet.</span>}
          </div>
          <div className="flex gap-2">
            <Input
              id="facilities"
              value={facilityInput}
              onChange={(event) => setFacilityInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  addFacility(facilityInput);
                }
              }}
              placeholder="Type a facility and press Enter"
            />
          </div>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {FACILITY_OPTIONS.filter((option) => !values.facilities.includes(option)).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => addFacility(option)}
                className="rounded-full border border-dashed px-2.5 py-1 text-xs text-muted-foreground hover:border-bronze hover:text-bronze-dark"
              >
                + {option}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="agentPhone">Contact phone</Label>
            <Input id="agentPhone" value={values.agentPhone} onChange={(event) => setField("agentPhone", event.target.value)} placeholder="+6012-345 6789" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="agentWhatsapp">WhatsApp number</Label>
            <Input id="agentWhatsapp" value={values.agentWhatsapp} onChange={(event) => setField("agentWhatsapp", event.target.value)} placeholder="+6012-345 6789" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="agentEmail">Contact email</Label>
            <Input id="agentEmail" type="email" value={values.agentEmail} onChange={(event) => setField("agentEmail", event.target.value)} placeholder="you@agency.my" />
          </div>
        </div>
      </div>
    </section>
  );
}
