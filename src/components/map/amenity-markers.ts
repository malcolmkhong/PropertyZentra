import type { MapMarker } from "@/components/map/map-view";
import type { MarkerKind } from "@/components/map/marker-kinds";

/** Amenity record as stored in the area JSON columns (transit, education, …). */
export type AmenityItem = { name: string; distanceKm: number; type?: string };

export type AmenityCategory = {
  kind: MarkerKind;
  items: AmenityItem[];
};

/**
 * Amenity records only carry name + distanceKm, so markers are plotted at their
 * recorded distance from `center` (area centre or project position) on spread
 * bearings. Positions are indicative, not exact coordinates.
 */
export function amenityMarkers(center: { lat: number; lng: number }, categories: AmenityCategory[]): MapMarker[] {
  const markers: MapMarker[] = [];
  let markerIndex = 0;
  const kmPerLngDegree = 111.32 * Math.cos((center.lat * Math.PI) / 180) || 1;

  for (const category of categories) {
    category.items.forEach((item, itemIndex) => {
      const distanceKm = Number(item.distanceKm);
      if (!Number.isFinite(distanceKm)) return;
      const bearing = ((markerIndex * 137.508 + itemIndex * 47) * Math.PI) / 180; // golden-angle spread
      const latOffset = (distanceKm * Math.cos(bearing)) / 110.574;
      const lngOffset = (distanceKm * Math.sin(bearing)) / kmPerLngDegree;
      markers.push({
        lat: center.lat + latOffset,
        lng: center.lng + lngOffset,
        label: item.type ? `${item.type} — ${item.name}` : item.name,
        price: `${distanceKm} km`,
        kind: category.kind,
      });
      markerIndex += 1;
    });
  }
  return markers;
}
