import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getFreshUser } from "@/lib/session";
import { ListingForm } from "../../_components/listing-form";

export const metadata: Metadata = { title: "Edit Listing" };

export default async function EditListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getFreshUser();
  if (!user) return null;

  // ownership: the listing must belong to this agent
  const listing = await db.property.findUnique({
    where: { id },
    select: {
      id: true,
      agentId: true,
      status: true,
      reviewNote: true,
      title: true,
      description: true,
      listingType: true,
      propertyType: true,
      price: true,
      areaId: true,
      projectId: true,
      address: true,
      postcode: true,
      city: true,
      state: true,
      bedrooms: true,
      bathrooms: true,
      carParks: true,
      builtUp: true,
      landArea: true,
      floor: true,
      totalFloors: true,
      tenure: true,
      furnish: true,
      condition: true,
      occupancy: true,
      facing: true,
      maintenanceFee: true,
      facilities: true,
      images: true,
      agentPhone: true,
      agentWhatsapp: true,
      agentEmail: true,
    },
  });
  if (!listing || listing.agentId !== user.id) notFound();

  if (listing.status === "SOLD" || listing.status === "RENTED") {
    return (
      <div className="mx-auto max-w-3xl rounded-lg border bg-card p-8 text-center">
        <h2 className="font-serif text-lg font-semibold">This listing is marked {listing.status.toLowerCase()}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Transactions details can no longer be edited. Change the status back to active from My Listings if the unit is available again.
        </p>
      </div>
    );
  }

  const [areas, projects] = await Promise.all([
    db.area.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, state: true } }),
    db.project.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  const parseJsonList = (v: string | null): string[] => {
    try {
      return JSON.parse(v || "[]");
    } catch {
      return [];
    }
  };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div>
        <h2 className="font-serif text-xl font-semibold tracking-tight">Edit listing</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {listing.status === "REJECTED"
            ? "This listing was rejected — update the details below and resubmit it for review."
            : listing.status === "PENDING"
              ? "This listing is pending review. You can still edit its details while it waits."
              : "Content changes are saved immediately and flagged for the platform team."}
        </p>
        {listing.status === "REJECTED" && listing.reviewNote && (
          <div className="mt-3 rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
            <p className="font-medium">Rejection reason from the review team:</p>
            <p className="mt-1">{listing.reviewNote}</p>
          </div>
        )}
      </div>
      <ListingForm
        mode="edit"
        propertyId={listing.id}
        areas={areas}
        projects={projects}
        initial={{
          title: listing.title,
          description: listing.description,
          listingType: listing.listingType,
          propertyType: listing.propertyType,
          price: String(listing.price),
          areaId: listing.areaId ?? "",
          projectId: listing.projectId ?? "",
          address: listing.address,
          postcode: listing.postcode ?? "",
          city: listing.city ?? "",
          state: listing.state ?? "",
          bedrooms: String(listing.bedrooms),
          bathrooms: String(listing.bathrooms),
          carParks: String(listing.carParks),
          builtUp: String(listing.builtUp),
          landArea: listing.landArea ? String(listing.landArea) : "",
          floor: listing.floor != null ? String(listing.floor) : "",
          totalFloors: listing.totalFloors != null ? String(listing.totalFloors) : "",
          tenure: listing.tenure,
          furnish: listing.furnish ?? "",
          condition: listing.condition ?? "",
          occupancy: listing.occupancy ?? "",
          facing: listing.facing ?? "",
          maintenanceFee: listing.maintenanceFee != null ? String(listing.maintenanceFee) : "",
          facilities: parseJsonList(listing.facilities),
          images: parseJsonList(listing.images),
          agentPhone: listing.agentPhone ?? "",
          agentWhatsapp: listing.agentWhatsapp ?? "",
          agentEmail: listing.agentEmail ?? "",
        }}
      />
    </div>
  );
}
