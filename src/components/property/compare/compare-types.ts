/**
 * Listing comparison (the /compare page and the chat's listing-compare block): the compared-listing
 * shape, the row definition type and pure helpers.
 */
import { parseList } from "@/lib/core/format";
import { monthlyInstalment } from "@/components/finance/loan-math";

export { COMPARE_KEY, MAX_COMPARE } from "@/components/property/property-card";

/** A listing as the compare page's property picker lists it (GET /api/properties). */
export type PickerItem = {
  slug: string;
  title: string;
  price: number;
  psf: number | null;
  listingType: string;
  address?: string;
  area?: { name: string; slug: string } | null;
};

export type CompareItem = PickerItem & {
  id: string;
  address?: string;
  builtUp: number;
  bedrooms: number;
  bathrooms: number;
  carParks: number;
  tenure: string;
  furnish?: string | null;
  condition?: string | null;
  occupancy?: string | null;
  maintenanceFee?: number | null;
  propertyType: string;
  verification: string;
  images: string;
  facilities?: string | null;
  area?: { name: string; slug: string; state: string } | null;
  project?: { name: string; slug: string; floors: number | null } | null;
};

/** Indicative monthly repayment at 90% financing, 4.0% p.a. over 35 years (null for a zero price). */
export function monthlyRepayment(price: number): number | null {
  const loan = price * 0.9;
  if (loan <= 0) return null;
  return monthlyInstalment(loan, 4.0, 35);
}

/** Asking price per sqft, rounded to whole ringgit (null without a built-up size). */
export function pricePerSqft(item: CompareItem): number | null {
  return item.builtUp > 0 ? Math.round(item.price / item.builtUp) : null;
}

/** Column indexes holding the best (lowest / highest) value; empty when fewer than two values are known. */
export function bestIndexes(values: (number | null)[], mode: "low" | "high"): Set<number> {
  const known = values
    .map((value, index) => ({ value, index }))
    .filter((entry): entry is { value: number; index: number } => entry.value != null && Number.isFinite(entry.value));
  if (known.length < 2) return new Set();
  const best =
    mode === "low"
      ? Math.min(...known.map((entry) => entry.value))
      : Math.max(...known.map((entry) => entry.value));
  return new Set(known.filter((entry) => entry.value === best).map((entry) => entry.index));
}

/** Facility names every compared listing has (in the first listing's order). */
export function sharedFacilities(items: CompareItem[]): string[] {
  const facilityLists = items.map((item) => parseList<string>(item.facilities));
  if (facilityLists.length === 0) return [];
  return facilityLists[0].filter((facility) => facilityLists.every((list) => list.includes(facility)));
}

export type RowDef = {
  label: string;
  value: (p: CompareItem) => number | null;
  render: (p: CompareItem) => React.ReactNode;
  best?: "low" | "high";
  bestOnlyIfAllSale?: boolean;
};
