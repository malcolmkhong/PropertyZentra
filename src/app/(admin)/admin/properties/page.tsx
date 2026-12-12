import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { PropertiesManager } from "./_components/properties-manager";
import type { PropertyListItem } from "./_components/properties-manager";
import { PAGE_SIZE } from "./_components/properties-manager/properties-types";

export const metadata: Metadata = {
  title: "Properties",
  description: "Manage property listings, verification, featuring and publishing status.",
};

export default async function AdminPropertiesPage() {
  const [rows, total, areas, agents, projects] = await Promise.all([
    db.property.findMany({
      orderBy: { postedAt: "desc" },
      take: PAGE_SIZE,
      include: {
        area: { select: { name: true } },
        project: { select: { name: true } },
      },
    }),
    db.property.count(),
    db.area.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, state: true } }),
    db.user.findMany({ where: { role: "AGENT" }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.project.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, areaId: true } }),
  ]);

  const items: PropertyListItem[] = rows.map((property) => ({
    id: property.id,
    slug: property.slug,
    title: property.title,
    description: property.description,
    listingType: property.listingType,
    propertyType: property.propertyType,
    price: property.price,
    originalPrice: property.originalPrice,
    bedrooms: property.bedrooms,
    bathrooms: property.bathrooms,
    carParks: property.carParks,
    builtUp: property.builtUp,
    landArea: property.landArea,
    floor: property.floor,
    totalFloors: property.totalFloors,
    tenure: property.tenure,
    furnish: property.furnish,
    condition: property.condition,
    occupancy: property.occupancy,
    facing: property.facing,
    maintenanceFee: property.maintenanceFee,
    facilities: property.facilities,
    images: property.images,
    areaId: property.areaId,
    projectId: property.projectId,
    areaName: property.area?.name ?? null,
    projectName: property.project?.name ?? null,
    address: property.address,
    postcode: property.postcode,
    city: property.city,
    state: property.state,
    latitude: property.latitude,
    longitude: property.longitude,
    featured: property.featured,
    viewCount: property.viewCount,
    status: property.status,
    verification: property.verification,
    agentId: property.agentId,
    postedAt: property.postedAt.toISOString(),
  }));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Properties</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage listings, verification, featuring and publishing status.
        </p>
      </div>
      <PropertiesManager
        initialItems={items}
        initialTotal={total}
        areas={areas}
        agents={agents}
        projects={projects}
      />
    </div>
  );
}
