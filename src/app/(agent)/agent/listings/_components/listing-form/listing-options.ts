/** Listing form values, option lists and shared types. */

export type ListingFormValues = {
  title: string;
  description: string;
  listingType: string;
  propertyType: string;
  price: string;
  areaId: string;
  projectId: string;
  address: string;
  postcode: string;
  city: string;
  state: string;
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
  facilities: string[];
  images: string[];
  agentPhone: string;
  agentWhatsapp: string;
  agentEmail: string;
};

export const PROPERTY_TYPES = ["CONDOMINIUM", "SERVICED_RESIDENCE", "APARTMENT", "TERRACE", "SEMI_DETACHED", "BUNGALOW", "TOWNHOUSE"];
export const TENURES = ["FREEHOLD", "LEASEHOLD", "MALAY_RESERVED"];
export const FURNISH = ["FULLY_FURNISHED", "PARTLY_FURNISHED", "UNFURNISHED"];
export const CONDITIONS = ["NEW", "RENOVATED", "WELL_MAINTAINED", "NEEDS_REFURBISHMENT", "ORIGINAL"];
export const OCCUPANCY = ["VACANT", "OWNER_OCCUPIED", "TENANT_OCCUPIED"];
export const FACILITY_OPTIONS = ["Swimming pool", "Gym", "Playground", "BBQ area", "Jogging track", "24-hour security", "CCTV", "Clubhouse", "Tennis court", "Multi-purpose hall", "Lift", "Covered car park", "Mini mart", "Sauna", "Wading pool", "Surau"];
export const STATES = ["Selangor", "Kuala Lumpur", "Putrajaya", "Johor", "Penang", "Perak", "Negeri Sembilan", "Melaka", "Kedah", "Kelantan", "Terengganu", "Pahang", "Sabah", "Sarawak"];

export type AreaOption = { id: string; name: string; state: string };
export type ProjectOption = { id: string; name: string };

/** Update one text field of the form */
export type SetField = (key: keyof ListingFormValues, value: string) => void;
