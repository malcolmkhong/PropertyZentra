import type { MapMarker } from "@/components/map/map-view";

export type AmenityItem = { name: string; distanceKm: number; type?: string };

export type AmenityCategory = {
  kind: NonNullable<MapMarker["kind"]>;
  items: AmenityItem[];
};

/**
 * Amenity records only carry name + distanceKm, so markers are plotted at their
 * recorded distance from the project position on spread bearings. Positions are
 * indicative, not exact coordinates.
 */
export function amenityMarkers(
  center: { lat: number; lng: number },
  categories: AmenityCategory[]
): MapMarker[] {
  const out: MapMarker[] = [];
  let slot = 0;
  const lngScale = 111.32 * Math.cos((center.lat * Math.PI) / 180) || 1;

  for (const cat of categories) {
    cat.items.forEach((item, i) => {
      const km = Number(item.distanceKm);
      if (!Number.isFinite(km)) return;
      const bearing = ((slot * 137.508 + i * 47) * Math.PI) / 180; // golden-angle spread
      const dLat = (km * Math.cos(bearing)) / 110.574;
      const dLng = (km * Math.sin(bearing)) / lngScale;
      out.push({
        lat: center.lat + dLat,
        lng: center.lng + dLng,
        label: item.type ? `${item.type} — ${item.name}` : item.name,
        price: `${km} km`,
        kind: cat.kind,
      });
      slot += 1;
    });
  }
  return out;
}
