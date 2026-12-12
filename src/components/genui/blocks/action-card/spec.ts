/**
 * action-card (GENUI-DESIGN.md §3.3, §3.8): a change the AI prepared — the existing confirmation
 * card (src/components/chat/action-card), unchanged. It binds the wildcard source (ANY_TOOL "*" of
 * types.ts): present.ts routes every PROPOSED / PENDING_APPROVAL step with its
 * `ActionProposal` here. The block's owner is the approval; the card reads its live status itself
 * (GET /api/ai/chat/actions), so the props are the proposal as written with the reply.
 * Pure: zod only, no React, no DB.
 */
import { z } from "zod";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import { ACTION_STATES, type ActionProposal } from "@/lib/ai/assistants/types";
import { actionCardTitle } from "@/components/chat/action-card/action-title";
import { ANY_TOOL, defineComponent, GENUI_LIMITS, type PresentInput, type PresentResult } from "@/lib/genui/types";


const change = z.object({ field: z.string(), label: z.string(), before: z.string().nullable(), after: z.string().nullable() });

const proposal = z.object({
  approvalId: z.string().min(1),
  state: z.enum(ACTION_STATES as [ActionProposal["state"], ...ActionProposal["state"][]]),
  tool: z.string().min(1),
  title: z.string(),
  needsApproval: z.boolean(),
  preview: z.object({
    target: z.object({ label: z.string(), href: z.string().optional() }).optional(),
    changes: z.array(change),
    notes: z.array(z.string()),
  }),
  sensitive: z.boolean().optional(),
  createdAt: z.string(),
}) satisfies z.ZodType<ActionProposal>;

const actionCardProps = z.object({ proposal });
export type ActionCardProps = { proposal: ActionProposal };

function presentProposal(input: PresentInput): PresentResult<ActionCardProps> {
  if (input.outcome === "EXECUTED" || !input.action) return null;
  const parsed = proposal.safeParse(input.action);
  return parsed.success ? { props: { proposal: parsed.data } } : null;
}

const HEAD: Record<ChatLanguage, string> = { en: "Prepared change", zh: "已准备的更改", ms: "Perubahan yang disediakan" };
const NO_VALUE = "—";

const changeLine = (item: z.infer<typeof change>) => `${item.label}: ${item.before ?? NO_VALUE} → ${item.after ?? NO_VALUE}`;
const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1)}…`);

export const actionCardSpec = defineComponent<ActionCardProps>({
  id: "action-card",
  version: 1,
  title: { en: "Change to review", zh: "待确认的更改", ms: "Perubahan untuk disemak" },
  whenToUse: "Shown automatically for every change the assistant prepares (confirmation card); never request it.",
  props: actionCardProps,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [{ tool: ANY_TOOL, present: presentProposal }],
  // Confirm / Submit / Cancel / Approve / Deny are the card's own decisions (/api/ai/chat/actions), not block actions
  actions: {},
  variants: {
    narrow: "the confirmation card, full width (its buttons wrap)",
    regular: "the confirmation card, full width",
    wide: "the confirmation card, full width",
  },
  limits: { maxBytes: GENUI_LIMITS.propsMaxBytes },
  fallback({ proposal: card }, lang) {
    const target = card.preview.target?.label;
    return [`${HEAD[lang]}: ${actionCardTitle(card, lang)}${target ? ` — ${target}` : ""}`, ...card.preview.changes.map(changeLine), ...card.preview.notes].join("\n");
  },
  replay({ proposal: card }) {
    const changes = card.preview.changes.map(changeLine).join("; ");
    return clip(`card ${card.tool} "${actionCardTitle(card, "en")}"${changes ? `: ${changes}` : ""} (${card.state.toLowerCase()})`, GENUI_LIMITS.replayMaxChars);
  },
});
