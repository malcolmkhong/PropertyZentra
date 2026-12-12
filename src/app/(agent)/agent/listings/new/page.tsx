import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { getFreshUser } from "@/lib/auth/server/session";
import { ListingForm } from "../_components/listing-form";

export const metadata: Metadata = { title: "New Listing" };

export default async function NewListingPage() {
  const user = await getFreshUser();
  if (!user) return null;

  const [areas, projects, agent] = await Promise.all([
    db.area.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, state: true } }),
    db.project.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.user.findUnique({ where: { id: user.id }, select: { phone: true, email: true } }),
  ]);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div>
        <h2 className="font-serif text-xl font-semibold tracking-tight">Create a new listing</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Submit the listing details below. An administrator reviews every submission before it goes live.
        </p>
      </div>
      <ListingForm
        mode="create"
        areas={areas}
        projects={projects}
        initial={{
          title: "",
          description: "",
          listingType: "SALE",
          propertyType: "CONDOMINIUM",
          price: "",
          areaId: "",
          projectId: "",
          address: "",
          postcode: "",
          city: "",
          state: "",
          bedrooms: "3",
          bathrooms: "2",
          carParks: "1",
          builtUp: "",
          landArea: "",
          floor: "",
          totalFloors: "",
          tenure: "FREEHOLD",
          furnish: "",
          condition: "",
          occupancy: "",
          facing: "",
          maintenanceFee: "",
          facilities: [],
          images: [],
          agentPhone: agent?.phone ?? "",
          agentWhatsapp: agent?.phone ?? "",
          agentEmail: agent?.email ?? "",
        }}
      />
    </div>
  );
}
