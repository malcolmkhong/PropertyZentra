import type { Metadata } from "next";
import { db } from "@/lib/db";
import { PropertiesManager } from "./_components/properties-manager";
import type { AreaOption, AgentOption, ProjectOption, PropertyListItem } from "./_components/properties-manager";

export const metadata: Metadata = {
  title: "Properties",
  description: "Manage property listings, verification, featuring and publishing status.",
};

export default async function AdminPropertiesPage() {
  const pageSize = 20;

  const [rows, total, areas, agents, projects] = await Promise.all([
    db.property.findMany({
      orderBy: { postedAt: "desc" },
      take: pageSize,
      include: {
        area: { select: { name: true, slug: true } },
        project: { select: { name: true, slug: true } },
      },
    }),
    db.property.count(),
    db.area.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, state: true } }),
    db.user.findMany({ where: { role: "AGENT" }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.project.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, areaId: true } }),
  ]);

  const items: PropertyListItem[] = rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    title: r.title,
    description: r.description,
    listingType: r.listingType,
    propertyType: r.propertyType,
    price: r.price,
    originalPrice: r.originalPrice,
    bedrooms: r.bedrooms,
    bathrooms: r.bathrooms,
    carParks: r.carParks,
    builtUp: r.builtUp,
    landArea: r.landArea,
    floor: r.floor,
    totalFloors: r.totalFloors,
    tenure: r.tenure,
    furnish: r.furnish,
    condition: r.condition,
    occupancy: r.occupancy,
    facing: r.facing,
    maintenanceFee: r.maintenanceFee,
    facilities: r.facilities,
    images: r.images,
    areaId: r.areaId,
    projectId: r.projectId,
    areaName: r.area?.name ?? null,
    projectName: r.project?.name ?? null,
    address: r.address,
    postcode: r.postcode,
    city: r.city,
    state: r.state,
    latitude: r.latitude,
    longitude: r.longitude,
    featured: r.featured,
    status: r.status,
    verification: r.verification,
    agentId: r.agentId,
    postedAt: r.postedAt.toISOString(),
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
        areas={areas as AreaOption[]}
        agents={agents as AgentOption[]}
        projects={projects as ProjectOption[]}
      />
    </div>
  );
}
