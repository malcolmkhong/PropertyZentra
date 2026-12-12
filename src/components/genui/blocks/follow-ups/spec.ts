/**
 * follow-ups (GENUI-DESIGN.md §3.1 level 3, §3.3): up to 3 suggested next questions as chips under
 * the answer. Model-only (ui_show, no tool data): text, never figures the tools did not return.
 * A chip sends its text as the user's next message (`prompt`: a normal, charged turn).
 * Pure: zod only, no React, no DB.
 */
import { z } from "zod";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import { defineComponent, GENUI_LIMITS, UI_SHOW_TOOL, type PresentInput, type PresentResult } from "@/lib/genui/types";

export const MAX_CHIPS = 3;
export const CHIP_MAX_CHARS = 60;

/** One suggested question: trimmed, one line, 2–60 characters. */
const chip = z.string().transform((text) => text.replace(/\s+/g, " ").trim()).pipe(z.string().min(2).max(CHIP_MAX_CHARS));

const followUpsProps = z.object({ chips: z.array(chip).min(1).max(MAX_CHIPS) });
export type FollowUpsProps = z.infer<typeof followUpsProps>;

const followUpsOptions = z.strictObject({ chips: z.array(chip).min(1).max(MAX_CHIPS).optional() });
export type FollowUpsOptions = z.infer<typeof followUpsOptions>;

/** ui_show options: the engine passes them validated; the step's own args otherwise (stored blocks, tests). */
function presentChips(input: PresentInput, options: FollowUpsOptions): PresentResult<FollowUpsProps> {
  const asked = (input.args as { component?: unknown }).component;
  if (asked !== undefined && asked !== "follow-ups") return null; // another ui_show component
  const chips = options.chips ?? (() => {
    const own = followUpsOptions.safeParse((input.args as { options?: unknown }).options);
    return own.success ? own.data.chips : undefined;
  })();
  if (!chips?.length) return null;
  return { props: { chips: [...new Set(chips)] } };
}

const HEAD: Record<ChatLanguage, string> = { en: "Suggested questions", zh: "推荐问题", ms: "Soalan dicadangkan" };
export const FOLLOW_UPS_TEXT = { heading: HEAD };

export const followUpsSpec = defineComponent<FollowUpsProps, FollowUpsOptions>({
  id: "follow-ups",
  version: 1,
  title: HEAD,
  whenToUse: "ui_show only: up to 3 short next questions the user may tap (options.chips, ≤ 60 chars each, in the reply language, no new figures).",
  props: followUpsProps,
  options: followUpsOptions,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [{ tool: UI_SHOW_TOOL, present: presentChips }],
  actions: { ask: { kind: "prompt", template: { en: "{text}", zh: "{text}", ms: "{text}" } } },
  variants: {
    narrow: "chips wrap, each full width when long (44 px on a phone)",
    regular: "one row of chips that wraps",
    wide: "one row of chips",
  },
  limits: { maxItems: MAX_CHIPS, maxBytes: 1024 },
  fallback(props, lang) {
    return [`${HEAD[lang]}:`, ...props.chips.map((text) => `- ${text}`)].join("\n");
  },
  replay(props) {
    const line = `follow-ups: ${props.chips.join(" | ")}`;
    return line.length <= GENUI_LIMITS.replayMaxChars ? line : `${line.slice(0, GENUI_LIMITS.replayMaxChars - 1)}…`;
  },
});
