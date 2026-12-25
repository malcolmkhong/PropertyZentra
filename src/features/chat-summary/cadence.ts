/**
 * [INPUT]: no runtime dependencies; reads message ids, roles and the previous summary boundary
 * [OUTPUT]: exports AUTOMATIC_SUMMARY_REFRESH_MESSAGES, countNewEligibleMessages() and shouldRefreshSummaryAutomatically()
 * [POS]: pure cadence policy for src/features/chat-summary; service.ts uses it so automatic post-turn refresh runs only after enough new messages, and tests import it without Prisma
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

/** Eligible messages required between automatic summary refreshes and provider compactions. */
export const AUTOMATIC_SUMMARY_REFRESH_MESSAGES = 10;

type BoundaryMessage = { id: string; role: string };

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
