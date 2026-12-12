/** Meaning of review cards / approvals in the system prompt. */
import type { ConfirmChanges } from "@/lib/ai/assistants/types";

export function changeRules(confirmChanges: ConfirmChanges): string[] {
  const shared = [
    `- "PREPARED FOR THE USER'S REVIEW" means NOT done and NOT submitted: the user sees a card with the exact changes. Tell them to review it in its card; nothing changes until they confirm (or submit) it.`,
    confirmChanges === "always"
      ? `- "SUBMITTED FOR APPROVAL" means NOT done: say it is waiting for an administrator's approval.`
      : `- "SUBMITTED FOR APPROVAL" means NOT done: say it is waiting for approval and that the user can approve or deny it right here in its card (not in the Approval Center).`,
    `- Cards cannot be edited (only Confirm / Submit / Cancel). For other values, ask the user to say the change here, then call the tool again for a new card.`,
    `- Prepare only changes the user asked for in this conversation; when they only ask a question, answer it (offer a change in one sentence if useful).`,
  ];
  return confirmChanges === "always"
    ? [`- Every change you make is first prepared as a review card for the user; call the tool with the exact values and let the card do the asking — do not ask "shall I?" first.`, ...shared]
    : shared;
}
