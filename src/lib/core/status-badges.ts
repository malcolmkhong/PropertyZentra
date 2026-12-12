/** Badge class names per domain status, shared by every portal that shows the same status (use with `<Badge variant="outline">`). */

/** Listing / project publishing status as shown in admin screens (ACTIVE stays neutral). */
export const PROPERTY_STATUS_BADGE: Record<string, string> = {
  ACTIVE: "",
  PENDING: "border-bronze-light bg-bronze-100 text-bronze-dark",
  SOLD: "border-transparent bg-charcoal text-white",
  RENTED: "border-transparent bg-charcoal-light text-white",
  INACTIVE: "border-transparent bg-muted text-muted-foreground",
  REJECTED: "border-destructive/40 bg-destructive/10 text-destructive",
};

/** Listing status as shown to the listing agent (ACTIVE highlighted green). */
export const AGENT_LISTING_STATUS_BADGE: Record<string, string> = {
  ...PROPERTY_STATUS_BADGE,
  ACTIVE: "border-emerald-200 bg-emerald-50 text-emerald-800",
};

/** Enquiry workflow status (NEW / IN_PROGRESS / RESOLVED). */
export const ENQUIRY_STATUS_BADGE: Record<string, string> = {
  NEW: "border-bronze-light bg-bronze-100 text-bronze-dark",
  IN_PROGRESS: "",
  RESOLVED: "border-transparent bg-muted text-muted-foreground",
};

/** Enquiry type (general, viewing, report, agent contact). */
export const ENQUIRY_TYPE_BADGE: Record<string, string> = {
  GENERAL: "",
  VIEWING: "border-bronze-light bg-bronze-50 text-bronze-dark",
  REPORT: "border-destructive/40 bg-destructive/10 text-destructive",
  AGENT_CONTACT: "border-transparent bg-charcoal text-white",
};

/** Viewing appointment status. */
export const VIEWING_STATUS_BADGE: Record<string, string> = {
  REQUESTED: "border-bronze-light bg-bronze-100 text-bronze-dark",
  SCHEDULED: "border-emerald-200 bg-emerald-50 text-emerald-800",
  COMPLETED: "border-transparent bg-charcoal text-white",
  CANCELLED: "border-transparent bg-muted text-muted-foreground",
  DECLINED: "border-destructive/40 bg-destructive/10 text-destructive",
};

/** Agent CRM lead status (NEW / CONTACTED / QUALIFIED / CONVERTED / LOST). */
export const LEAD_STATUS_BADGE: Record<string, string> = {
  NEW: "border-bronze-light bg-bronze-100 text-bronze-dark",
  CONTACTED: "border-emerald-200 bg-emerald-50 text-emerald-800",
  QUALIFIED: "border-transparent bg-charcoal text-white",
  CONVERTED: "border-transparent bg-emerald-700 text-white",
  LOST: "border-transparent bg-muted text-muted-foreground",
};

/** Credit ledger entry reason. */
export const CREDIT_REASON_BADGE: Record<string, string> = {
  CHAT_USAGE: "border-transparent bg-muted text-muted-foreground",
  ADMIN_ADJUST: "border-bronze-100 bg-bronze-50 text-bronze-dark",
  PURCHASE: "border-transparent bg-emerald-700 text-white",
  WELCOME_GRANT: "border-transparent bg-charcoal text-white",
  REFUND: "border-transparent bg-destructive text-white",
};

/**
 * AI action (Approval) lifecycle status — the chat confirmation cards and the Approval Center:
 * bronze = waiting (PROPOSED dashed: a draft nobody submitted yet), emerald = done, destructive = denied / failed, muted = closed.
 */
export const AI_ACTION_STATUS_BADGE: Record<string, string> = {
  PROPOSED: "border-dashed border-bronze-light bg-bronze-50 text-bronze-dark",
  PENDING: "border-bronze-light bg-bronze-100 text-bronze-dark",
  APPROVED: "border-emerald-200 bg-emerald-50 text-emerald-800",
  REJECTED: "border-destructive/40 bg-destructive/10 text-destructive",
  FAILED: "border-destructive/40 bg-destructive/10 text-destructive",
  CANCELLED: "border-transparent bg-muted text-muted-foreground",
  EXPIRED: "border-transparent bg-muted text-muted-foreground",
};

/** AI copilot run status (admin copilots page and the AI overview fleet strip). */
export const COPILOT_STATUS_BADGE: Record<string, string> = {
  IDLE: "border-transparent bg-muted text-muted-foreground",
  RUNNING: "border-bronze-100 bg-bronze-50 text-bronze-dark animate-pulse",
  PAUSED: "border-transparent bg-charcoal text-white",
  ERROR: "border-transparent bg-destructive text-white",
};
