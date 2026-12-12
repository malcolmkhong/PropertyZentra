/**
 * "Listings added per month" (last 12 calendar months in Malaysia time), shared by the admin
 * dashboard page and GET /api/admin/dashboard. Server-only (reads the database).
 */
import { db } from "@/lib/core/db";
import { malaysiaDayRange, malaysiaIsoDate } from "@/lib/core/format";

const TREND_MONTHS = 12;

/** `month` "YYYY-MM", `label` short month name ("Dec"). */
export type MonthlyListingCount = { month: string; label: string; count: number };

/** The `count` calendar months (Malaysia time) ending with the month that contains `now`, oldest first. */
function lastMonths(now: Date, count: number): { month: string; label: string }[] {
  const [year, month] = malaysiaIsoDate(now).split("-").map(Number);
  return Array.from({ length: count }, (_, index) => {
    const monthStart = new Date(Date.UTC(year, month - count + index, 1));
    return {
      month: `${monthStart.getUTCFullYear()}-${String(monthStart.getUTCMonth() + 1).padStart(2, "0")}`,
      label: monthStart.toLocaleDateString("en-MY", { month: "short", timeZone: "UTC" }),
    };
  });
}

/** Listings created per Malaysia calendar month over the last 12 months (months without listings count 0). */
export async function getListingsPerMonth(now = new Date()): Promise<MonthlyListingCount[]> {
  const months = lastMonths(now, TREND_MONTHS);
  const since = malaysiaDayRange(`${months[0].month}-01`)!.start;
  const rows = await db.property.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true } });
  const counts = new Map<string, number>();
  for (const row of rows) {
    const month = malaysiaIsoDate(row.createdAt).slice(0, 7);
    counts.set(month, (counts.get(month) ?? 0) + 1);
  }
  return months.map((m) => ({ ...m, count: counts.get(m.month) ?? 0 }));
}
