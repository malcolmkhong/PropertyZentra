/** Admin projects manager: shared types, option lists and empty form. */
import { NO_SELECTION } from "@/lib/core/format";

export const PAGE_SIZE = 20;

export type { AreaOption } from "@/components/admin/area-select";

export type ProjectListItem = {
  id: string;
  slug: string;
  name: string;
  developer: string;
  type: string;
  tenure: string;
  address: string | null;
  areaId: string | null;
  areaName: string | null;
  completionYear: number | null;
  totalUnits: number | null;
  blocks: number | null;
  floors: number | null;
  maintenanceFee: number | null;
  description: string;
  facilities: string | null;
  image: string | null;
  images: string | null;
  latitude: number | null;
  longitude: number | null;
  medianPsf: number | null;
  priceFrom: number | null;
  status: string;
  verified: boolean;
};

export type ApiProject = ProjectListItem & { area?: { name: string } | null };

/** List row from an API item (flattens the nested relation names). */
export function toProjectListItem(apiProject: ApiProject): ProjectListItem {
  const { area, ...rest } = apiProject;
  return { ...rest, areaName: apiProject.areaName ?? area?.name ?? null };
}

export type ProjectFormState = {
  name: string;
  developer: string;
  type: string;
  tenure: string;
  areaId: string;
  completionYear: string;
  totalUnits: string;
  blocks: string;
  floors: string;
  maintenanceFee: string;
  description: string;
  facilities: string;
  address: string;
  latitude: string;
  longitude: string;
  medianPsf: string;
  priceFrom: string;
  image: string;
  images: string;
  status: string;
  verified: boolean;
};

/** Typed single-field setter for the project form. */
export type SetProjectField = <K extends keyof ProjectFormState>(key: K, value: ProjectFormState[K]) => void;

export const EMPTY_FORM: ProjectFormState = {
  name: "",
  developer: "",
  type: "CONDOMINIUM",
  tenure: "FREEHOLD",
  areaId: NO_SELECTION,
  completionYear: "",
  totalUnits: "",
  blocks: "",
  floors: "",
  maintenanceFee: "",
  description: "",
  facilities: "",
  address: "",
  latitude: "",
  longitude: "",
  medianPsf: "",
  priceFrom: "",
  image: "",
  images: "",
  status: "ACTIVE",
  verified: false,
};

export const PROJECT_TYPE_LABELS: Record<string, string> = {
  CONDOMINIUM: "Condominium",
  APARTMENT: "Apartment",
  SERVICED_RESIDENCE: "Serviced Residence",
  TOWNHOUSE: "Townhouse",
};

/** Publishing statuses an admin can set on a project (form select and list filter). */
export const PROJECT_STATUSES = ["ACTIVE", "PENDING", "INACTIVE"] as const;
