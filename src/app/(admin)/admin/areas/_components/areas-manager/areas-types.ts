/** Admin areas manager: shared types, empty form and amenity text <-> JSON helpers. */
import { parseList, splitList } from "@/lib/core/format";

export const PAGE_SIZE = 20;

export type AreaListItem = {
  id: string;
  slug: string;
  name: string;
  state: string;
  city: string;
  district: string | null;
  postcode: string | null;
  description: string;
  latitude: number;
  longitude: number;
  image: string | null;
  medianPrice: number | null;
  medianPsf: number | null;
  avgRentPsf: number | null;
  rentalYield: number | null;
  yoyGrowth: number | null;
  volume12m: number | null;
  transit: string | null;
  education: string | null;
  shopping: string | null;
  healthcare: string | null;
  groceries: string | null;
  parks: string | null;
  listingsCount: number;
};

export type ApiArea = AreaListItem & { _count?: { properties: number } };

/** List row from an API item (listing count from `_count.properties` when not flattened yet). */
export function toAreaListItem(apiArea: ApiArea): AreaListItem {
  const { _count, ...rest } = apiArea;
  return { ...rest, listingsCount: apiArea.listingsCount ?? _count?.properties ?? 0 };
}

type Amenity = { name: string; distanceKm: number | null };
type TransitAmenity = Amenity & { type?: string };

/** Distance typed after a "|" separator, or null when blank / not a number. */
function distanceOrNull(text: string | undefined): number | null {
  const distance = text ? parseFloat(text) : NaN;
  return Number.isFinite(distance) ? distance : null;
}

/** Amenity JSON column ? textarea text, one "Name | km" per line. */
export function amenitiesToText(json: string | null): string {
  return parseList<Amenity>(json)
    .map((amenity) => (amenity.distanceKm != null ? `${amenity.name} | ${amenity.distanceKm}` : amenity.name))
    .join("\n");
}
/** Transit JSON column ? textarea text, one "Type | Name | km" per line. */
export function transitToText(json: string | null): string {
  return parseList<TransitAmenity>(json)
    .map((station) => `${station.type ?? ""} | ${station.name} | ${station.distanceKm ?? ""}`)
    .join("\n");
}
/** Textarea "Name | km" lines ? amenity list (lines without a name are dropped). */
export function parseAmenityLines(text: string): Amenity[] {
  return splitList(text, "\n")
    .map((line) => {
      const parts = line.split("|").map((part) => part.trim());
      return { name: parts[0] ?? "", distanceKm: distanceOrNull(parts[1]) };
    })
    .filter((amenity) => amenity.name !== "");
}
/** Textarea "Type | Name | km" lines ? transit list (lines without a name are dropped). */
export function parseTransitLines(text: string): TransitAmenity[] {
  return splitList(text, "\n")
    .map((line) => {
      const parts = line.split("|").map((part) => part.trim());
      return { type: parts[0] ?? "", name: parts[1] ?? "", distanceKm: distanceOrNull(parts[2]) };
    })
    .filter((station) => station.name !== "");
}

export type AreaFormState = {
  name: string;
  slug: string;
  state: string;
  city: string;
  district: string;
  postcode: string;
  description: string;
  latitude: string;
  longitude: string;
  medianPrice: string;
  medianPsf: string;
  avgRentPsf: string;
  rentalYield: string;
  yoyGrowth: string;
  volume12m: string;
  image: string;
  transit: string;
  education: string;
  shopping: string;
  healthcare: string;
  groceries: string;
  parks: string;
};

/** Typed single-field setter for the area form. */
export type SetAreaField = <K extends keyof AreaFormState>(key: K, value: AreaFormState[K]) => void;

export const EMPTY_FORM: AreaFormState = {
  name: "",
  slug: "",
  state: "",
  city: "",
  district: "",
  postcode: "",
  description: "",
  latitude: "",
  longitude: "",
  medianPrice: "",
  medianPsf: "",
  avgRentPsf: "",
  rentalYield: "",
  yoyGrowth: "",
  volume12m: "",
  image: "",
  transit: "",
  education: "",
  shopping: "",
  healthcare: "",
  groceries: "",
  parks: "",
};
