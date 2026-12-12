/**
 * Lead statuses and sources — DB-free, so client screens (agent leads page, chat blocks), the
 * admin dashboard and the services / AI tools name them the same way.
 * CONVERTED is the closed deal: shown as "Deal closed". AI_CHAT marks a lead the platform created
 * from an enquiry or viewing request sent through the AI chat (never typed in by hand).
 */
export const LEAD_STATUSES = ["NEW", "CONTACTED", "QUALIFIED", "CONVERTED", "LOST"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = { NEW: "New", CONTACTED: "Contacted", QUALIFIED: "Qualified", CONVERTED: "Deal closed", LOST: "Lost" };

/** Everyday words for a status ("deal closed", "won"), accepted wherever a lead status is typed. */
export const LEAD_STATUS_WORDS: Record<string, string> = {
  DEAL_CLOSED: "CONVERTED", CLOSED_DEAL: "CONVERTED", DEAL: "CONVERTED", CLOSED: "CONVERTED", WON: "CONVERTED", CONVERT: "CONVERTED", CLOSED_WON: "CONVERTED",
  CONTACT: "CONTACTED", QUALIFY: "QUALIFIED", DEAD: "LOST", CLOSED_LOST: "LOST",
};

/** "Deal closed" for CONVERTED, "New" for NEW …; unknown codes unchanged. */
export function leadStatusLabel(status: string): string {
  return LEAD_STATUS_LABELS[status as LeadStatus] ?? status;
}

/** Sources a person picks when typing a lead in. */
export const LEAD_SOURCES = ["MANUAL", "WALK_IN", "REFERRAL", "PORTAL", "OTHER"] as const;
/** Set only by the platform: the lead came from an enquiry / viewing request sent through the AI chat. */
export const AI_CHAT_LEAD_SOURCE = "AI_CHAT";

export const LEAD_SOURCE_LABELS: Record<string, string> = { MANUAL: "Manual entry", WALK_IN: "Walk-in", REFERRAL: "Referral", PORTAL: "Portal", OTHER: "Other", [AI_CHAT_LEAD_SOURCE]: "AI chat" };

/** "AI chat" for AI_CHAT, "Walk-in" for WALK_IN …; unknown codes unchanged. */
export function leadSourceLabel(source: string): string {
  return LEAD_SOURCE_LABELS[source] ?? source;
}
