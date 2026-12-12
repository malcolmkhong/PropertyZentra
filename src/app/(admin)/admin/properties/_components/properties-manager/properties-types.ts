/** Admin properties manager: shared types, form defaults and row predicates. */
import { NO_SELECTION } from "@/lib/core/format";

export const PAGE_SIZE = 20;

export type { AreaOption } from "@/components/admin/area-select";
/** Listing type labels (form select and list filter) — shared with the AI dock's tables. */
export { LISTING_TYPE_LABELS } from "@/lib/core/format";

export type AgentOption = { id: string; name: string };
export type ProjectOption = { id: string; name: string; areaId: string | null };

export type PropertyListItem = {
  id: string;
  slug: string;
  title: string;
  description: string;
  listingType: string;
  propertyType: string;
  price: number;
  originalPrice: number | null;
  bedrooms: number;
  bathrooms: number;
  carParks: number;
  builtUp: number;
  landArea: number | null;
  floor: number | null;
  totalFloors: number | null;
  tenure: string;
  furnish: string | null;
  condition: string | null;
  occupancy: string | null;
  facing: string | null;
  maintenanceFee: number | null;
  facilities: string | null;
  images: string;
  areaId: string | null;
  projectId: string | null;
  areaName: string | null;
  projectName: string | null;
  address: string;
  postcode: string | null;
  city: string | null;
  state: string | null;
  latitude: number | null;
  longitude: number | null;
  featured: boolean;
  /** page views (admin only — never shown on the public site) */
  viewCount: number;
  status: string;
  verification: string;
  agentId: string | null;
  postedAt: string;
};

export type ApiProperty = PropertyListItem & {
  area?: { name: string } | null;
  project?: { name: string } | null;
};

/** List row from an API item (flattens the nested relation names). */
export function toPropertyListItem(apiProperty: ApiProperty): PropertyListItem {
  const { area, project, ...rest } = apiProperty;
  return {
    ...rest,
    areaName: apiProperty.areaName ?? area?.name ?? null,
    projectName: apiProperty.projectName ?? project?.name ?? null,
  };
}

export type PropertyFormState = {
  title: string;
  description: string;
  listingType: string;
  propertyType: string;
  price: string;
  originalPrice: string;
  bedrooms: string;
  bathrooms: string;
  carParks: string;
  builtUp: string;
  landArea: string;
  floor: string;
  totalFloors: string;
  tenure: string;
  furnish: string;
  condition: string;
  occupancy: string;
  facing: string;
  maintenanceFee: string;
  areaId: string;
  projectId: string;
  address: string;
  postcode: string;
  city: string;
  state: string;
  latitude: string;
  longitude: string;
  images: string;
  facilities: string;
  featured: boolean;
  status: string;
  verification: string;
  agentId: string;
};

export type SetPropertyField = <K extends keyof PropertyFormState>(key: K, value: PropertyFormState[K]) => void;

export const EMPTY_FORM: PropertyFormState = {
  title: "",
  description: "",
  listingType: "SALE",
  propertyType: "CONDOMINIUM",
  price: "",
  originalPrice: "",
  bedrooms: "",
  bathrooms: "",
  carParks: "",
  builtUp: "",
  landArea: "",
  floor: "",
  totalFloors: "",
  tenure: "FREEHOLD",
  furnish: "PARTLY_FURNISHED",
  condition: "WELL_MAINTAINED",
  occupancy: "VACANT",
  facing: "",
  maintenanceFee: "",
  areaId: NO_SELECTION,
  projectId: NO_SELECTION,
  address: "",
  postcode: "",
  city: "",
  state: "",
  latitude: "",
  longitude: "",
  images: "",
  facilities: "",
  featured: false,
  status: "ACTIVE",
  verification: "UNVERIFIED",
  agentId: NO_SELECTION,
};

export const canApprove = (row: PropertyListItem) => row.verification !== "VERIFIED" || row.status === "PENDING";
