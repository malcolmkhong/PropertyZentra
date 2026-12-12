import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { AreasManager } from "./_components/areas-manager";
import type { AreaListItem } from "./_components/areas-manager";
import { PAGE_SIZE } from "./_components/areas-manager/areas-types";

export const metadata: Metadata = {
  title: "Areas",
  description: "Manage area guides, amenity lists and market statistics per area.",
};

export default async function AdminAreasPage() {
  const [rows, total, states] = await Promise.all([
    db.area.findMany({
      orderBy: { name: "asc" },
      take: PAGE_SIZE,
      include: { _count: { select: { properties: true } } },
    }),
    db.area.count(),
    db.area.findMany({ distinct: ["state"], orderBy: { state: "asc" }, select: { state: true } }),
  ]);

  const items: AreaListItem[] = rows.map((area) => ({
    id: area.id,
    slug: area.slug,
    name: area.name,
    state: area.state,
    city: area.city,
    district: area.district,
    postcode: area.postcode,
    description: area.description,
    latitude: area.latitude,
    longitude: area.longitude,
    image: area.image,
    medianPrice: area.medianPrice,
    medianPsf: area.medianPsf,
    avgRentPsf: area.avgRentPsf,
    rentalYield: area.rentalYield,
    yoyGrowth: area.yoyGrowth,
    volume12m: area.volume12m,
    transit: area.transit,
    education: area.education,
    shopping: area.shopping,
    healthcare: area.healthcare,
    groceries: area.groceries,
    parks: area.parks,
    listingsCount: area._count.properties,
  }));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Areas</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage area guides, amenities, coordinates and per-area market figures.
        </p>
      </div>
      <AreasManager initialItems={items} initialTotal={total} states={states.map((row) => row.state)} />
    </div>
  );
}
