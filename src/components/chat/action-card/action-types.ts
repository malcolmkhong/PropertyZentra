/** How a confirmation card looks in each state (DESIGN D3). */
import type { ActionState } from "@/lib/ai/assistants/types";
import type { ChatStrings } from "@/lib/chat/chat-i18n";
import { AI_ACTION_STATUS_BADGE } from "@/lib/core/status-badges";

/**
 * What the card shows: `review` (the owner confirms / submits), `awaiting` (submitted, an admin
 * decides), `needsOk` (an admin looks at a request they can decide), then one of the outcomes.
 */
export type CardView = "review" | "awaiting" | "needsOk" | "done" | "denied" | "failed" | "cancelled" | "expired";

export function cardView(state: ActionState, viewerIsAdmin: boolean): CardView {
  switch (state) {
    case "PROPOSED": return "review";
    case "PENDING": return viewerIsAdmin ? "needsOk" : "awaiting";
    case "APPROVED": return "done";
    case "REJECTED": return "denied";
    case "FAILED": return "failed";
    case "EXPIRED": return "expired";
    default: return "cancelled";
  }
}

/** Badge colours: the Approval Center's, per lifecycle status (AI_ACTION_STATUS_BADGE). */
export const CARD_BADGE: Record<CardView, string> = {
  review: AI_ACTION_STATUS_BADGE.PROPOSED,
  awaiting: AI_ACTION_STATUS_BADGE.PENDING,
  needsOk: AI_ACTION_STATUS_BADGE.PENDING,
  done: AI_ACTION_STATUS_BADGE.APPROVED,
  denied: AI_ACTION_STATUS_BADGE.REJECTED,
  failed: AI_ACTION_STATUS_BADGE.FAILED,
  cancelled: AI_ACTION_STATUS_BADGE.CANCELLED,
  expired: AI_ACTION_STATUS_BADGE.EXPIRED,
};

/** The card's 3 px left accent in the status colour. */
export const CARD_ACCENT: Record<CardView, string> = {
  review: "border-l-bronze",
  awaiting: "border-l-bronze",
  needsOk: "border-l-bronze",
  done: "border-l-emerald-600",
  denied: "border-l-destructive",
  failed: "border-l-destructive",
  cancelled: "border-l-muted-foreground/40",
  expired: "border-l-muted-foreground/40",
};

export function cardBadgeLabel(view: CardView, t: ChatStrings): string {
  switch (view) {
    case "review": return t.stateReview;
    case "awaiting": return t.stateAwaiting;
    case "needsOk": return t.stateNeedsOk;
    case "done": return t.stateDone;
    case "denied": return t.stateDenied;
    case "failed": return t.stateFailed;
    case "expired": return t.stateExpired;
    default: return t.stateCancelled;
  }
}
