/** Property detail page shared types and constants (amenity kinds and their legend labels). */
import type { MarkerKind } from "@/components/map/marker-kinds";

export type Amenity = { name: string; distanceKm?: number; type?: string };

export type AmenityKey = "transit" | "education" | "shopping" | "healthcare" | "groceries" | "parks";

export type AreaAmenities = Record<AmenityKey, Amenity[]>;

export const AMENITY_KINDS: { key: AmenityKey; kind: MarkerKind; legend: string }[] = [
  { key: "transit", kind: "transit", legend: "Transit" },
  { key: "education", kind: "education", legend: "Education" },
  { key: "shopping", kind: "shopping", legend: "Shopping" },
  { key: "healthcare", kind: "healthcare", legend: "Healthcare" },
  { key: "groceries", kind: "groceries", legend: "Groceries" },
  { key: "parks", kind: "parks", legend: "Parks" },
];
