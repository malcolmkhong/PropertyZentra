"use client";

/** Agent listing form (create / edit): sections, submit and resubmission notice. */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { apiErrorMessage, apiJson } from "@/lib/core/api-client";
import type { AreaOption, ListingFormValues, ProjectOption, SetField } from "./listing-options";
import { BasicsSection } from "./basics-section";
import { DetailsSection } from "./details-section";
import { PhotosSection } from "./photos-section";
import { ExtrasSection } from "./extras-section";

export type { ListingFormValues } from "./listing-options";

export function ListingForm({
  mode,
  initial,
  areas,
  projects,
  propertyId,
}: {
  mode: "create" | "edit";
  initial: ListingFormValues;
  areas: AreaOption[];
  projects: ProjectOption[];
  propertyId?: string;
}) {
  const router = useRouter();
  const [values, setValues] = useState<ListingFormValues>(initial);
  const [uploading, setUploading] = useState(false);
  const [submitting, startTransition] = useTransition();
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const setField: SetField = (key, value) => setValues((current) => ({ ...current, [key]: value }));

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      const payload = {
        ...values,
        price: parseFloat(values.price),
        bedrooms: parseInt(values.bedrooms || "0", 10),
        bathrooms: parseInt(values.bathrooms || "0", 10),
        carParks: parseInt(values.carParks || "0", 10),
        builtUp: parseFloat(values.builtUp),
        landArea: values.landArea ? parseFloat(values.landArea) : null,
        floor: values.floor ? parseInt(values.floor, 10) : null,
        totalFloors: values.totalFloors ? parseInt(values.totalFloors, 10) : null,
        maintenanceFee: values.maintenanceFee ? parseFloat(values.maintenanceFee) : null,
        areaId: values.areaId || null,
        projectId: values.projectId || null,
        furnish: values.furnish || null,
        condition: values.condition || null,
        occupancy: values.occupancy || null,
        facing: values.facing || null,
        state: values.state || null,
        postcode: values.postcode || null,
        city: values.city || null,
      };
      let saved: { resubmitted?: boolean };
      try {
        saved = await apiJson<{ resubmitted?: boolean }>(
          mode === "create" ? "/api/agent/listings" : `/api/agent/listings/${propertyId}`,
          { method: mode === "create" ? "POST" : "PATCH", body: JSON.stringify(payload) },
          "Could not save the listing."
        );
      } catch (error) {
        toast.error(apiErrorMessage(error, "Could not save the listing."));
        return;
      }
      if (mode === "create") {
        toast.success("Listing submitted", { description: "It is now pending review by an administrator." });
        router.push("/agent/listings");
      } else {
        if (saved.resubmitted) {
          setStatusNote("Your edits were saved and the listing was resubmitted for review.");
          toast.success("Resubmitted for review");
        } else {
          toast.success("Listing updated");
        }
        router.refresh();
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-8">
      <BasicsSection values={values} setField={setField} areas={areas} projects={projects} />
      <DetailsSection values={values} setField={setField} />
      <PhotosSection
        images={values.images}
        onChange={(update) => setValues((current) => ({ ...current, images: update(current.images) }))}
        uploading={uploading}
        onUploadingChange={setUploading}
      />
      <ExtrasSection values={values} setField={setField} onFacilitiesChange={(update) => setValues((current) => ({ ...current, facilities: update(current.facilities) }))} />

      {statusNote && (
        <div className="rounded-md border border-bronze-light bg-bronze-50 px-4 py-3 text-sm text-bronze-dark" role="status">
          {statusNote}
        </div>
      )}

      <div className="flex items-center justify-end gap-3">
        <Button asChild variant="outline" type="button">
          <Link href="/agent/listings">Cancel</Link>
        </Button>
        <Button type="submit" disabled={submitting || uploading} className="bg-bronze text-white hover:bg-bronze-dark">
          {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {mode === "create" ? "Submit for review" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
