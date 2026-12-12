/**
 * Traffic level from a speed ratio — the one rule that turns TomTom's raw
 * numbers into a word a buyer can act on. Kept free of any database or SDK
 * import so it can be tested on its own.
 */

/** How busy the roads are, as a plain reading of the live speed ratio. */
export type TrafficLevel = "free-flow" | "moderate" | "heavy" | "unknown";

/**
 * `ratio` is current speed as a share of free-flow speed:
 * 1 = free flow, 0 = standstill.
 */
export function trafficLevelFromRatio(ratio: number | null): TrafficLevel {
  if (ratio == null || Number.isNaN(ratio)) return "unknown";
  if (ratio >= 0.75) return "free-flow";
  if (ratio >= 0.45) return "moderate";
  return "heavy";
}
