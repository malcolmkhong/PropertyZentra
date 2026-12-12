/** Shared formatting helpers (Malaysian ringgit, psf, dates). */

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

export function formatDate(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString("en-MY", { day: "numeric", month: "short", year: "numeric" });
}

export function formatDateTime(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleString("en-MY", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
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
