/** Year-on-year change label and its explanation, shared by the market intelligence page and the assistants' market blocks. */

/** Signed one-decimal percentage label, or "—" when there is no comparable month. */
export function formatChangeVsYearAgo(change: number | null | undefined): string {
  return change == null ? "—" : `${change >= 0 ? "+" : ""}${change.toFixed(1)}%`;
}

/** Shared explanation used in the section descriptions and the methodology list. */
export const CHANGE_VS_YEAR_AGO_NOTE =
  "Change compares the latest month with the same month one year earlier; “—” means that month is not in the data yet.";
