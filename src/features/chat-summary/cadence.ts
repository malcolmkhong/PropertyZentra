/**
 * [INPUT]: no runtime dependencies; reads message ids, roles and the previous summary boundary
 * [OUTPUT]: exports AUTOMATIC_SUMMARY_REFRESH_MESSAGES, countNewEligibleMessages(), shouldRefreshSummaryAutomatically() and summaryMayBeDueAfterTurn()
 * [POS]: pure cadence policy for src/features/chat-summary; service.ts and chat-turn use it so automatic post-turn refresh runs only after enough new messages, and tests import it without Prisma
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

/** Eligible messages required between automatic summary refreshes and provider compactions. */
export const AUTOMATIC_SUMMARY_REFRESH_MESSAGES = 10;

type BoundaryMessage = { id?: string | null; role: string };

function isEligible(message: BoundaryMessage): boolean {
  return message.role === "USER" || message.role === "ASSISTANT";
}

/** Count USER/ASSISTANT messages after the saved summary boundary (or all when no boundary is in the window). */
export function countNewEligibleMessages(messages: readonly BoundaryMessage[], boundaryId?: string | null): number {
  if (!boundaryId) return messages.filter(isEligible).length;
  const index = messages.findIndex((message) => message.id === boundaryId);
  if (index < 0) return messages.filter(isEligible).length;
  return messages.slice(index + 1).filter(isEligible).length;
}

/** Automatic post-turn refresh is due only after enough new eligible messages. */
export function shouldRefreshSummaryAutomatically(messages: readonly BoundaryMessage[], boundaryId?: string | null): boolean {
  return countNewEligibleMessages(messages, boundaryId) >= AUTOMATIC_SUMMARY_REFRESH_MESSAGES;
}

/**
 * Cheap pre-response prediction: after the pending USER and ASSISTANT messages are stored,
 * can the automatic summary cadence be due? A missing boundary inside loaded history is
 * treated as due because older messages may already satisfy the threshold.
 */
export function summaryMayBeDueAfterTurn(
  history: readonly BoundaryMessage[],
  boundaryId?: string | null,
): boolean {
  if (boundaryId && !history.some((message) => message.id === boundaryId)) return true;
  return shouldRefreshSummaryAutomatically(
    [...history, { id: "__pending_user__", role: "USER" }, { id: "__pending_assistant__", role: "ASSISTANT" }],
    boundaryId,
  );
}
