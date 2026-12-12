/** Shared formatting helpers (Malaysian ringgit, psf, dates, labels) and form-input parsing. */

export function formatRM(n: number | null | undefined, opts?: { compact?: boolean }): string {
  if (n == null || Number.isNaN(n)) return "—";
  if (opts?.compact) {
    if (Math.abs(n) >= 1_000_000) {
      const m = n / 1_000_000;
      return `RM ${m % 1 === 0 ? m.toFixed(0) : m.toFixed(2)}m`;
    }
    if (Math.abs(n) >= 1_000) return `RM ${(n / 1_000).toFixed(0)}k`;
  }
  return `RM ${Math.round(n).toLocaleString("en-MY")}`;
}

/** Amount held in sen (RM 0.01 units, e.g. AI credit balances) as "RM 12.50". */
export function formatSen(sen: number): string {
  return `RM ${(sen / 100).toFixed(2)}`;
}

/** AI credits in sen: "8 sen" below RM 1, else "RM 1.20". */
export function formatCredits(sen: number): string {
  return sen < 100 ? `${Math.round(sen)} sen` : formatSen(sen);
}

/** Compact token count: 940 → "940", 12,400 → "12.4K", 1,250,000 → "1.3M". */
export function formatTokens(count: number): string {
  if (count < 1000) return String(count);
  if (count < 1_000_000) return `${(count / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}

/** Full token count with thousands separators: 12400 → "12,400". */
export function formatTokenCount(count: number): string {
  return count.toLocaleString("en-MY");
}

/** AI provider cost in US dollars, small amounts kept readable: "$0.0041". */
export function formatUsd(amount: number): string {
  return `$${amount < 0.01 ? amount.toFixed(4) : amount.toFixed(2)}`;
}

export function formatPsf(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  return `RM ${Math.round(n).toLocaleString("en-MY")} psf`;
}

export function formatPsfShort(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  return `RM ${Math.round(n)}/sqft`;
}

export function formatSqft(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  return `${Math.round(n).toLocaleString("en-MY")} sqft`;
}

/**
 * Every date and time is shown in Malaysia time, whatever the server's or browser's own time zone
 * (Vercel runs on UTC): a viewing booked for 3:00 pm shows 3:00 pm everywhere.
 */
export const APP_TIME_ZONE = "Asia/Kuala_Lumpur";

/** Malaysia's fixed offset from UTC (no daylight saving): +08:00. */
const APP_UTC_OFFSET_MS = 8 * 60 * 60 * 1000;

export function formatDate(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString("en-MY", { day: "numeric", month: "short", year: "numeric", timeZone: APP_TIME_ZONE });
}

export function formatDateTime(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleString("en-MY", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: APP_TIME_ZONE });
}

/** Calendar date in Malaysia time as "YYYY-MM-DD" (CSV exports, `<input type="date">` defaults). */
export function malaysiaIsoDate(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: APP_TIME_ZONE });
}

/**
 * Start and end instants of a calendar day in Malaysia time, for date-range filters:
 * "2026-12-07" → 2026-12-06T16:00:00.000Z … 2026-12-07T15:59:59.999Z. Null for anything but YYYY-MM-DD.
 */
export function malaysiaDayRange(day: string): { start: Date; end: Date } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const utcMidnight = Date.parse(`${day}T00:00:00.000Z`);
  if (Number.isNaN(utcMidnight)) return null;
  const start = new Date(utcMidnight - APP_UTC_OFFSET_MS);
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1) };
}

const MONTH_ABBREVIATIONS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Market-statistic period "2025-03" as "Mar 2025" (or "Mar 25" with `short`); any other string is returned unchanged. */
export function formatPeriod(period: string, opts?: { short?: boolean }): string {
  const [year, month] = period.split("-");
  const monthIndex = Number(month) - 1;
  if (!year || !(monthIndex >= 0 && monthIndex < 12)) return period;
  return `${MONTH_ABBREVIATIONS[monthIndex]} ${opts?.short ? year.slice(2) : year}`;
}

export function timeAgo(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}

/** Safe JSON list parser for String-based JSON columns. */
export function parseList<T = string>(json: string | null | undefined, fallback: T[] = []): T[] {
  if (!json) return fallback;
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? (v as T[]) : fallback;
  } catch {
    return fallback;
  }
}

/** Safe JSON object parser for String-based JSON columns. */
export function parseObj<T = Record<string, unknown>>(json: string | null | undefined, fallback: T): T {
  if (!json) return fallback;
  try {
    return JSON.parse(json) as T;
  } catch {
    return fallback;
  }
}

export const PROPERTY_TYPE_LABELS: Record<string, string> = {
  CONDOMINIUM: "Condominium",
  SERVICED_RESIDENCE: "Serviced Residence",
  APARTMENT: "Apartment",
  TERRACE: "Terrace House",
  SEMI_DETACHED: "Semi-Detached",
  BUNGALOW: "Bungalow",
  TOWNHOUSE: "Townhouse",
};

export const TENURE_LABELS: Record<string, string> = {
  FREEHOLD: "Freehold",
  LEASEHOLD: "Leasehold",
  MALAY_RESERVED: "Malay Reserved",
};

export const STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Active",
  PENDING: "Pending review",
  SOLD: "Sold",
  RENTED: "Rented",
  INACTIVE: "Inactive",
};

export function labelize(v?: string | null): string {
  if (!v) return "—";
  return v.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

export const LISTING_TYPE_LABELS: Record<string, string> = { SALE: "For sale", RENT: "For rent" };

/** Home-loan product types (BankProduct.type). */
export const LOAN_TYPE_LABELS: Record<string, string> = { CONVENTIONAL: "Conventional", ISLAMIC: "Islamic" };

/**
 * One-word status / type codes of the other records the AI tools list (enquiries, viewings, leads,
 * approvals, content, copilots, workflows, sources, logs, accounts, market data — NEW2): words as
 * the screens show them. Multi-word codes ("IN_PROGRESS") are title-cased by enumCodeLabel.
 */
export const RECORD_CODE_LABELS: Record<string, string> = {
  // enquiries (type, status), viewings, notifications
  GENERAL: "General", VIEWING: "Viewing", REPORT: "Report", AGENT_CONTACT: "Agent contact",
  NEW: "New", IN_PROGRESS: "In progress", RESOLVED: "Resolved",
  REQUESTED: "Requested", SCHEDULED: "Scheduled", COMPLETED: "Completed", CANCELLED: "Cancelled", DECLINED: "Declined",
  ENQUIRY: "Enquiry", APPOINTMENT: "Viewing", LISTING: "Listing", ACCOUNT: "Account", SYSTEM: "System",
  // leads
  CONTACTED: "Contacted", QUALIFIED: "Qualified", CONVERTED: "Converted", LOST: "Lost",
  MANUAL: "Manual", WALK_IN: "Walk-in", REFERRAL: "Referral", PORTAL: "Portal", OTHER: "Other",
  // blog / news / approvals
  DRAFT: "Draft", IN_REVIEW: "In review", APPROVED: "Approved", PUBLISHED: "Published", ARCHIVED: "Archived",
  PROPOSED: "Proposed", REJECTED: "Rejected", FAILED: "Failed", EXPIRED: "Expired",
  PROPERTY: "Listing", PROJECT: "Project", BLOG: "Blog", NEWS: "News", TRANSACTION: "Transaction", MARKET_DATA: "Market data", AI_ACTION: "AI action",
  MARKET: "Market", POLICY: "Policy", FINANCING: "Financing", INFRASTRUCTURE: "Infrastructure", INDUSTRY: "Industry", LEGAL: "Legal",
  // copilots, workflows, research sources, logs
  RESEARCH: "Research", CONTENT: "Content", QUALITY: "Quality", PUBLISHING: "Publishing", MONITORING: "Monitoring", ORCHESTRATION: "Orchestration",
  IDLE: "Idle", RUNNING: "Running", PAUSED: "Paused", ERROR: "Error", SUCCESS: "Success", PARTIAL: "Partial",
  SCHEDULE: "Scheduled", GOVERNMENT: "Government", BANK: "Bank", BLOCKED: "Blocked",
  INFO: "Info", WARN: "Warning", AUDIT: "Audit",
  // accounts, payments, listings, market statistics
  USER: "Member", AGENT: "Agent", ADMIN: "Admin", GUEST: "Guest", SUSPENDED: "Suspended", PAID: "Paid",
  VERIFIED: "Verified", UNVERIFIED: "Unverified", AGENT_SUBMITTED: "Agent submitted",
  NATIONAL: "National", STATE: "State", AREA: "Area", TYPE: "Property type",
};

const ENUM_CODE_LABELS: Record<string, string> = { ...RECORD_CODE_LABELS, ...PROPERTY_TYPE_LABELS, ...TENURE_LABELS, ...STATUS_LABELS, ...LISTING_TYPE_LABELS, ...LOAN_TYPE_LABELS };

/**
 * Display text of a value from AI tool output: a known enum code gets its label ("CONVENTIONAL" →
 * "Conventional", "SEMI_DETACHED" → "Semi-Detached", "SCHEDULED" → "Scheduled"), any other SNAKE_CASE
 * code is title-cased ("FULLY_FURNISHED" → "Fully Furnished"); everything else (names, abbreviations
 * such as "BLR" or "KLCC") is kept. The tool executors write their lists with these labels too, so
 * the model's own answer uses the same words.
 */
export function enumCodeLabel(value: string): string {
  // own keys only: "constructor" / "toString" must not resolve to Object.prototype members
  if (Object.hasOwn(ENUM_CODE_LABELS, value)) return ENUM_CODE_LABELS[value];
  return /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$/.test(value) ? labelize(value) : value;
}

/**
 * Result line of an approval / confirmation card as people read it (Q10/N13). Lines stored before
 * the server wrote labels can hold internal details — "Updated listing X (id cmx…, slug x-y):
 * price, priceHistory. Status ACTIVE." — this drops record ids and slugs, writes field names as words
 * and enum codes as labels: "Updated listing X: price, price history. Status Active."
 */
export function readableResultText(text: string): string {
  return text
    .replace(/\s*\([^()]*\b(?:id|slug)\b[^()]*\)/gi, "")
    .replace(/,?\s*\bid[:=\s]+c[a-z0-9]{20,}\b/gi, "")
    .replace(/,?\s*\bslug[:=\s]+[a-z0-9]+(?:-[a-z0-9]+)+\b/gi, "")
    .replace(/\bc[a-z0-9]{24}\b/g, "")
    .replace(/\b[a-z]+(?:[A-Z][a-z0-9]*)+\b/g, (word) => word.replace(/([A-Z])/g, " $1").toLowerCase())
    .replace(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*\b/g, (code) => enumCodeLabel(code))
    .replace(/\.{2,}/g, ".")
    .replace(/\s+([,.:;])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/** URL slug from free text: lowercase ASCII words joined by "-", accents folded, max 80 chars. */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/* ---- Form input parsing (controlled string inputs → API payload values) ---- */

/** List-filter value meaning "no filter" (the leading "All …" option). */
export const ALL_FILTER = "ALL";

/** Select value meaning "nothing chosen" (Radix Select cannot use an empty string). */
export const NO_SELECTION = "NONE";

/** Number typed into an input, or null when blank / not a number. */
export function toNumberOrNull(v: string): number | null {
  if (v.trim() === "") return null;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

/** Number shown in a controlled input: "" for null / undefined, else the number as text. */
export function toInputText(n: number | null | undefined): string {
  return n == null ? "" : String(n);
}

/** Whole number typed into an input (rounded), or null when blank / not a number. */
export function toIntOrNull(v: string): number | null {
  const n = toNumberOrNull(v);
  return n === null ? null : Math.round(n);
}

/** Non-empty trimmed items of a delimited text input, e.g. "a, b,,c" → ["a", "b", "c"]. */
export function splitList(text: string, separator: string | RegExp = ","): string[] {
  return text.split(separator).map((item) => item.trim()).filter(Boolean);
}

/** Select value, or null when empty or `NO_SELECTION`. */
export function selectionOrNull(v: string): string | null {
  return v && v !== NO_SELECTION ? v : null;
}
