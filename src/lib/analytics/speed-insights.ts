/**
 * [INPUT]: depends on public-route policy from ./paths; receives Speed Insights vital events from the root consent bridge
 * [OUTPUT]: exports SpeedInsightsEvent and sanitizeSpeedInsightsEvent
 * [POS]: pure event gate for Vercel Speed Insights within analytics; drops events without WEB_ANALYTICS consent, keeps only public paths and removes query/hash before send
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { isAnalyticsPath, normalizeAnalyticsPath } from "./paths";

export type SpeedInsightsEvent = {
  type: "vital";
  url: string;
  route?: string;
};

/** Return a safe public-path event, or null when consent is absent or the route is private. */
export function sanitizeSpeedInsightsEvent(
  event: SpeedInsightsEvent,
  options: { webAnalytics: boolean },
): SpeedInsightsEvent | null {
  if (options.webAnalytics !== true || typeof event.url !== "string") return null;
  let parsed: URL;
  try {
    parsed = new URL(event.url, "https://propertyzentra.invalid");
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  const path = normalizeAnalyticsPath(parsed.pathname);
  if (!isAnalyticsPath(path)) return null;
  return { ...event, url: path };
}
