/**
 * The line a block shows when its server action failed: the gate's own reason for a refused or
 * invalid change (422 tool_error), else the shared "try again" / rate-limit text. Used by every
 * view that proposes a change (action-form, record-list rows, listing-cards "Edit price").
 */
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import { genuiStrings } from "@/lib/genui/i18n";
import type { BlockActionOutcome } from "@/lib/genui/types";

export function outcomeErrorText(outcome: BlockActionOutcome, lang: ChatLanguage): string | null {
  if (outcome.ok) return null;
  const strings = genuiStrings(lang);
  if (outcome.code === "rate_limited") return strings.rateLimited;
  return outcome.code === "tool_error" && outcome.error ? outcome.error : strings.actionFailed;
}
