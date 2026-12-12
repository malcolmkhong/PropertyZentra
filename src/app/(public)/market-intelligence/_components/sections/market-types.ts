/** Market intelligence page: shared data shapes for the streamed sections and the year-on-year helpers. */
import type { MarketStatistic } from "@prisma/client";

/** Latest row of one scope plus its % change vs the same month a year earlier (null when that month is missing). */
export type StatWithChange = { stat: MarketStatistic; changeVsYearAgo: number | null };

export type MarketData = {
  national: MarketStatistic[];
  latestByState: StatWithChange[];
  latestByArea: StatWithChange[];
  latestByType: StatWithChange[];
  areaMeta: Map<string, { name: string; state: string }>;
  transactions: {
    id: string;
    date: Date;
    price: number;
    psf: number;
    size: number;
    propertyType: string;
    isSample: boolean;
    source: string;
    areaName: string | null;
  }[];
  latestPeriod: string | null;
  lastUpdated: Date | null;
};

/** "2026-11" → "2025-11": the period exactly one year before a `YYYY-MM` period. */
export function sameMonthLastYear(period: string): string {
  return `${Number(period.slice(0, 4)) - 1}${period.slice(4)}`;
}

/** % change of the latest median price vs the row for the same month a year earlier, rounded to 0.1; null when that row is missing or zero. */
export function changeVsYearAgo(latest: MarketStatistic, series: MarketStatistic[]): number | null {
  const yearAgoPeriod = sameMonthLastYear(latest.period);
  const yearAgo = series.find((row) => row.period === yearAgoPeriod);
  if (!yearAgo || yearAgo.medianPrice <= 0) return null;
  return Math.round(((latest.medianPrice - yearAgo.medianPrice) / yearAgo.medianPrice) * 1000) / 10;
}
