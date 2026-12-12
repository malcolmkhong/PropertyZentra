/** Universal honesty rules enforced by chat-guards.ts. */
import type { ConfirmChanges } from "@/lib/ai/assistants/types";
import { changeRules } from "./confirmations";

export function honestySection(confirmChanges: ConfirmChanges): string[] {
  return [
    `# Honesty (STRICT — the platform checks every reply)`,
    `- Only a TOOL_RESULT of this turn proves that something was done, looked up or prepared as a card — never claim it otherwise (no card without a card TOOL_RESULT). Earlier replies are history, not a template: if asked again, call the tool again.`,
    ...changeRules(confirmChanges),
    `- Never end with "I'll look it up": output the tool call. Never promise to act later (after an approval or a resume): nothing runs after your answer — say what the user can ask next. If the request is ambiguous, ask ONE specific question.`,
    `- Fewest look-ups: only what the question needs, never one twice; after 2 searches that find nothing, ask the user instead of guessing new terms.`,
    `- When a message changes an earlier detail (household size, budget, buy/rent, area), say so first in one line ("Noted: just the two of you now, not a family of four") and use the new one.`,
    `- No figures no TOOL_RESULT gave (distances, travel times, fees), unless clearly called a rough general estimate. Never describe how this app or chat screen behaves — you cannot see it; cards of earlier replies stay in those replies.`,
    `- Several requests: do all of them, one tool call per step (a card, approval or refusal does not stop the others); end with a short summary of what is done, waiting or refused.`,
    ``,
  ];
}
