/**
 * Pure, client-safe constants that describe the run parameters admins can
 * configure per copilot. The automation engine (server-side) imports the
 * same lists so the UI options and the engine defaults can never drift.
 *
 * This module must stay free of server-only imports (db, SDK...).
 */

/** Built-in blog topics the blog writer rotates through when no custom list is configured. */
export const BLOG_TOPICS = [
  "subsale property negotiation tips Malaysia",
  "rental yield investing Malaysia condos",
  "first time home buyer Malaysia financing",
  "MRT transit oriented development property value Malaysia",
] as const;

/** Friendly labels for the built-in blog topics (used by the chip multi-select). */
export const BLOG_TOPIC_PRESETS: { value: string; label: string }[] = [
  { value: "first time home buyer Malaysia financing", label: "First-time home buyer & financing" },
  { value: "subsale property negotiation tips Malaysia", label: "Subsale negotiation tips" },
  { value: "rental yield investing Malaysia condos", label: "Rental yield investing (condos)" },
  { value: "MRT transit oriented development property value Malaysia", label: "MRT / transit impact on value" },
];

/** Valid range for the news researcher's items-per-run parameter (validated on the API too). */
export const MAX_ITEMS_RANGE = { min: 1, max: 4 } as const;

/** Research focus options of the market researcher (no topic = rotate daily between them). */
export const MARKET_TOPICS = [
  { value: "napic_release", label: "NAPIC market report releases" },
  { value: "banking_rates", label: "Bank home-loan rates" },
  { value: "weekly_digest", label: "Weekly market digest" },
] as const;

export type ParamKind = "maxItems" | "topics" | "topic";

/** The one run parameter each configurable copilot reads; copilots not listed take no run params. */
export const PARAM_FIELDS: Record<string, { kind: ParamKind }> = {
  news_research: { kind: "maxItems" },
  blog_writer: { kind: "topics" },
  market_research: { kind: "topic" },
};
