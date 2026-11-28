import type { Metadata } from "next";
import { db } from "@/lib/db";
import { AreasManager } from "./_components/areas-manager";
import type { AreaListItem } from "./_components/areas-manager";

export const metadata: Metadata = {
  title: "Areas",
  description: "Manage area guides, amenity lists and market statistics per area.",
};

export default async function AdminAreasPage() {
  const pageSize = 20;

  const [rows, total, states] = await Promise.all([
    db.area.findMany({
      orderBy: { name: "asc" },
      take: pageSize,
      include: { _count: { select: { properties: true } } },
    }),
    db.area.count(),
    db.area.findMany({ distinct: ["state"], orderBy: { state: "asc" }, select: { state: true } }),
  ]);

  const items: AreaListItem[] = rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    state: r.state,
    city: r.city,
    district: r.district,
    postcode: r.postcode,
    description: r.description,
    latitude: r.latitude,
    longitude: r.longitude,
    image: r.image,
    medianPrice: r.medianPrice,
    medianPsf: r.medianPsf,
    avgRentPsf: r.avgRentPsf,
    rentalYield: r.rentalYield,
    yoyGrowth: r.yoyGrowth,
    volume12m: r.volume12m,
    transit: r.transit,
    education: r.education,
    shopping: r.shopping,
    healthcare: r.healthcare,
    groceries: r.groceries,
    parks: r.parks,
    listingsCount: r._count.properties,
  }));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Areas</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage area guides, amenities, coordinates and per-area market figures.
        </p>
      </div>
      <AreasManager initialItems={items} initialTotal={total} states={states.map((s) => s.state)} />
    </div>
  );
}
