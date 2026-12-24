/**
 * [INPUT]: no runtime dependencies; receives event names and property bags from UI success paths and server payment fulfillment
 * [OUTPUT]: exports CLIENT_EVENT_NAMES, ClientEventName, CLIENT_EVENT_PROPERTIES and sanitizeEventProperties
 * [POS]: allowlist boundary for analytics properties; unknown keys, nested objects and free-text contact data never reach PostHog
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

export const CLIENT_EVENT_NAMES = [
  "user_signed_up",
  "user_signed_in",
  "property_saved",
  "property_unsaved",
  "search_saved",
  "enquiry_submitted",
  "viewing_requested",
  "listing_reported",
  "contact_form_submitted",
  "agent_application_submitted",
  "credits_purchased",
] as const;

export type ClientEventName = (typeof CLIENT_EVENT_NAMES)[number];

const CLIENT_EVENT_PROPERTIES: Record<ClientEventName, readonly string[]> = {
  user_signed_up: ["method", "newsletter_opt_in"],
  user_signed_in: ["method", "portal"],
  property_saved: ["property_id", "listing_type", "property_type"],
  property_unsaved: ["property_id", "listing_type"],
  search_saved: ["alerts_enabled", "filter_count", "filter_keys"],
  enquiry_submitted: ["property_id", "listing_type", "source"],
  viewing_requested: ["property_id", "listing_type"],
  listing_reported: ["property_id", "listing_type"],
  contact_form_submitted: ["topic", "is_agent_contact"],
  agent_application_submitted: ["previous_status"],
  credits_purchased: ["gateway", "amount_sen", "credits_sen", "currency"],
};

const MAX_STRING = 120;
const MAX_ARRAY = 30;

function cleanValue(value: unknown): string | number | boolean | string[] | undefined {
  if (typeof value === "boolean" || typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "string") return value.slice(0, MAX_STRING);
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === "string")
      .slice(0, MAX_ARRAY)
      .map((item) => item.slice(0, MAX_STRING));
  }
  return undefined;
}

/** Keep only review-approved primitive properties for the named event. */
export function sanitizeEventProperties(
  event: ClientEventName,
  properties: Record<string, unknown> | undefined,
): Record<string, string | number | boolean | string[]> {
  const out: Record<string, string | number | boolean | string[]> = {};
  if (!properties) return out;
  for (const key of CLIENT_EVENT_PROPERTIES[event]) {
    const value = cleanValue(properties[key]);
    if (value !== undefined) out[key] = value;
  }
  return out;
}
