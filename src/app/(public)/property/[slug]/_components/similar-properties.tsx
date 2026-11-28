import { db } from "@/lib/db";
import { PropertyCard } from "@/components/property/property-card";

const CARD_INCLUDE = {
  area: { select: { name: true, slug: true, state: true } },
  project: { select: { name: true, slug: true, floors: true } },
} as const;

/** Streamed server component — 3 similar active listings (area + type, with fallbacks). */
export async function SimilarProperties({
  areaId,
  propertyType,
  excludeId,
}: {
  areaId: string | null;
  propertyType: string;
  excludeId: string;
}) {
  const primary = await db.property.findMany({
    where: {
      ...(areaId ? { areaId } : {}),
      propertyType,
      status: "ACTIVE",
      id: { not: excludeId },
    },
    include: CARD_INCLUDE,
    orderBy: [{ featured: "desc" }, { postedAt: "desc" }],
    take: 3,
  });

  let picked = primary;
  if (picked.length < 3 && areaId) {
    const exclude = [excludeId, ...picked.map((p) => p.id)];
    const sameArea = await db.property.findMany({
      where: { areaId, status: "ACTIVE", id: { notIn: exclude } },
      include: CARD_INCLUDE,
      orderBy: [{ featured: "desc" }, { postedAt: "desc" }],
      take: 3 - picked.length,
    });
    picked = [...picked, ...sameArea];
  }
  if (picked.length < 3) {
    const exclude = [excludeId, ...picked.map((p) => p.id)];
    const sameType = await db.property.findMany({
      where: { propertyType, status: "ACTIVE", id: { notIn: exclude } },
      include: CARD_INCLUDE,
      orderBy: [{ featured: "desc" }, { postedAt: "desc" }],
      take: 3 - picked.length,
    });
    picked = [...picked, ...sameType];
  }

  if (picked.length === 0) return null;

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {picked.map((p) => (
        <PropertyCard
          key={p.id}
          property={{ ...p, psf: p.builtUp > 0 ? Math.round(p.price / p.builtUp) : null, areaName: p.area?.name ?? null, projectName: p.project?.name ?? null }}
        />
      ))}
    </div>
  );
}
