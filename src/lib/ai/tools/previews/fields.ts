/**
 * Card wording for the fields of an action preview: readable labels ("Built-up", "Car parks") and
 * values ("RM 1,620,000", "1,200 sqft", "Yes", "Fully Furnished"), and the generic "before → after"
 * list built from a tool's arguments and the record's current values (preflight `before`).
 */
import { formatDateTime, formatRM, formatSqft, labelize } from "@/lib/core/format";
import type { ToolArgs } from "@/lib/ai/tools/executors";
import { malaysiaDateTimeArg } from "@/lib/ai/tools/executors/shared";

export type ActionChange = { field: string; label: string; before: string | null; after: string | null };

/** Arguments that pick the record (or the kind of action) rather than change a field. */
export const IDENTITY_ARGS = new Set(["id", "slug", "key", "approvalId", "inquiryId", "savedSearchId", "type", "action", "propertyId", "propertySlug", "listing"]);

const LABELS: Record<string, string> = {
  builtUp: "Built-up",
  landArea: "Land area",
  carParks: "Car parks",
  totalFloors: "Total floors",
  totalUnits: "Total units",
  completionYear: "Completion year",
  maintenanceFee: "Maintenance fee",
  originalPrice: "Original price",
  priceFrom: "Price from",
  medianPrice: "Median price",
  medianPsf: "Median psf",
  avgRentPsf: "Average rent psf",
  rentalYield: "Rental yield (%)",
  yoyGrowth: "Year-on-year growth (%)",
  yoyChange: "Year-on-year change (%)",
  volume12m: "Volume (12 months)",
  propertyType: "Property type",
  listingType: "Listing type",
  agentStatus: "Agent status",
  agentPhone: "Agent phone",
  agentWhatsapp: "Agent WhatsApp",
  agentEmail: "Agent email",
  seoTitle: "SEO title",
  seoDescription: "SEO description",
  sourceUrl: "Source link",
  feedUrl: "Feed link",
  baseUrl: "Base URL",
  apiKey: "API key",
  newSlug: "New slug",
  newName: "New name",
  costLimitUsd: "Cost limit (USD)",
  intervalMinutes: "Interval (minutes)",
  timeoutMinutes: "Timeout (minutes)",
  maxRetries: "Retries",
  requireApproval: "Needs approval",
  scheduledAt: "Scheduled for",
  preferredAt: "Preferred time",
  targetPrice: "Target price",
  alertsEnabled: "Email alerts",
  emailNotifications: "Email notifications",
  priceAlertEmails: "Price alert emails",
  notifyEnquiry: "Enquiry notifications",
  notifyAppointment: "Viewing notifications",
  notifyListing: "Listing notifications",
  notifyAccount: "Account notifications",
  networkAccess: "Network access",
  customFlavor: "Protocol",
  responseNote: "Note to the requester",
  reviewNote: "Review note",
  guestName: "Guest name",
  guestEmail: "Guest email",
  guestPhone: "Guest phone",
  relatedAreas: "Related areas",
  relatedCategories: "Related categories",
  aiSummary: "AI summary",
  isSample: "Sample data",
  projectName: "Project name",
  scopeValue: "Scope value",
  ownerEmail: "Owner email",
  ownerType: "Owner type",
  sourceNames: "Research sources",
};

const MONEY_FIELDS = new Set(["price", "originalPrice", "priceFrom", "medianPrice", "maintenanceFee", "targetPrice", "minLoanAmount", "maxLoanAmount"]);
const AREA_FIELDS = new Set(["builtUp", "landArea", "size"]);
/** Date-time arguments, shown as the screens show a date and time (Malaysia time). */
const DATE_TIME_FIELDS = new Set(["preferredAt", "scheduledAt"]);
/** Numbers shown without thousands separators. */
const PLAIN_NUMBER_FIELDS = new Set(["postcode", "completionYear", "year", "latitude", "longitude", "floor", "totalFloors"]);
/** Upper-case codes ("FULLY_FURNISHED") are shown as words; ids and keys are not codes. */
const CODE = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/;
const MAX_VALUE_CHARS = 160;
/** Text the user sends to someone else (enquiry message, viewing note): the card shows (nearly) all of it. */
const SENT_TEXT_FIELDS = new Set(["message", "note"]);
const MAX_SENT_TEXT_CHARS = 1000;

/** "maintenanceFee" → "Maintenance fee" (known fields have a hand-written label). */
export function fieldLabel(field: string): string {
  if (LABELS[field]) return LABELS[field];
  const words = field.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const clip = (text: string) => (text.length > MAX_VALUE_CHARS ? `${text.slice(0, MAX_VALUE_CHARS - 1)}…` : text);

/** One value as the card shows it; null = empty. */
export function displayValue(field: string, value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (value instanceof Date) return formatDateTime(value);
  if (typeof value === "string" && DATE_TIME_FIELDS.has(field)) {
    // "2026-12-10T15:00" is Malaysia time, as the tools read it
    const at = new Date(malaysiaDateTimeArg({ [field]: value }, field) ?? "");
    if (!Number.isNaN(at.getTime())) return formatDateTime(at);
  }
  if (typeof value === "boolean") return value ? "Yes" : "No";
  const numeric = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" && !Number.isNaN(Number(value)) ? Number(value) : null;
  if (numeric !== null && MONEY_FIELDS.has(field)) return formatRM(numeric);
  if (numeric !== null && AREA_FIELDS.has(field)) return formatSqft(numeric);
  if (typeof value === "number") return PLAIN_NUMBER_FIELDS.has(field) ? String(value) : value.toLocaleString("en-MY", { maximumFractionDigits: 6 });
  if (Array.isArray(value)) return clip(value.map((item) => displayValue(field, item) ?? "").filter(Boolean).join(", ")) || null;
  if (typeof value === "object") return clip(JSON.stringify(value));
  const text = String(value).trim();
  if (text === "true" || text === "false") return text === "true" ? "Yes" : "No";
  if (SENT_TEXT_FIELDS.has(field)) return text.length > MAX_SENT_TEXT_CHARS ? `${text.slice(0, MAX_SENT_TEXT_CHARS - 1)}…` : text;
  return clip(CODE.test(text) && text.length > 1 ? labelize(text) : text);
}

/** A JSON list column ('["Pool","Gym"]') as the list it holds, so it compares with a list argument. */
function storedValue(value: unknown): unknown {
  if (typeof value !== "string" || !value.startsWith("[")) return value;
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : value;
  } catch {
    return value;
  }
}

export function change(field: string, before: unknown, after: unknown, label = fieldLabel(field)): ActionChange {
  return { field, label, before: displayValue(field, storedValue(before)), after: displayValue(field, after) };
}

/**
 * The fields a call sets, from its arguments: with the record's current values (an update) only
 * the fields that really change are listed; without them (a new record) every value is listed.
 */
export function fieldChanges(args: ToolArgs, before: Record<string, unknown> | undefined): ActionChange[] {
  return Object.entries(args)
    .filter(([field, value]) => !IDENTITY_ARGS.has(field) && value !== undefined)
    .map(([field, value]) => change(field, before && field in before ? before[field] : null, value))
    .filter((c) => !(before && c.before === c.after));
}
