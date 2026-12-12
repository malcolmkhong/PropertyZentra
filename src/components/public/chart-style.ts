/** Shared Recharts styling for the public charts (market, home-loan and investment pages). */

/** Tooltip box style (`contentStyle`). */
export const CHART_TOOLTIP_STYLE = {
  borderRadius: 8,
  border: "1px solid #E2E4E5",
  boxShadow: "0 1px 3px rgba(37,43,48,0.08)",
  fontSize: 12,
} as const;

/** Compact axis tick for ringgit amounts: "1.2m", "350k", "900" (negative values keep their sign). */
export function compactAxisNumber(value: number): string {
  const sign = value < 0 ? "-" : "";
  const magnitude = Math.abs(value);
  if (magnitude >= 1_000_000) return `${sign}${(magnitude / 1_000_000).toFixed(1)}m`;
  if (magnitude >= 1_000) return `${sign}${Math.round(magnitude / 1_000)}k`;
  return `${sign}${Math.round(magnitude)}`;
}
