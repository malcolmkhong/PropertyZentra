/**
 * Shared stubs of the engine protocol tests (tests/genui/protocol*.test.ts): test components (a
 * private spec list passed as deps.specs, so the lead-owned registry stays untouched), a scripted
 * model, a gate stub and runTurn() — runChatTurn with stub ChatTurnDeps (no AI, no DB).
 */
import { z } from "zod";
import { runChatTurn, type ChatTurnDeps, type ChatTurnEvent, type RunChatTurnInput } from "@/lib/ai/chat-engine";
import { specIndex } from "@/lib/genui/present";
import { toolByName } from "@/lib/ai/tools/catalog";
import { UI_SHOW_TOOL, ANY_TOOL, defineComponent } from "@/lib/genui/types";
import type { AiCompletionResult, RunAiCompletionOptions } from "@/lib/ai/runtime";
import type { GateDecision, GateInput } from "@/lib/ai/tools/gate";

// ---------------------------------------------------------------- test components

export const item = z.object({ slug: z.string(), title: z.string() });
export const cardsProps = z.object({ items: z.array(item), expected: z.number().optional(), highlight: z.array(z.string()).optional() });
export type CardsProps = z.infer<typeof cardsProps>;
export const NO_VARIANTS = { narrow: "", regular: "", wide: "" };
export const TITLES = { en: "Test", zh: "测试", ms: "Ujian" };

export const cardsSpec = defineComponent<CardsProps, { title?: string }>({
  id: "test-cards",
  version: 1,
  title: TITLES,
  whenToUse: "Listings found by a search, as cards.",
  props: cardsProps,
  options: z.object({ title: z.string().max(60).optional() }),
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [
    {
      tool: "property_search",
      default: true,
      skeleton: (args) => ({ expected: typeof args.limit === "number" ? args.limit : 8 }),
      present: (input) => {
        const items = (input.result?.data as { items?: unknown } | undefined)?.items;
        if (!Array.isArray(items)) return null;
        return { props: { items: items as CardsProps["items"], ...(input.mentionedListings ? { highlight: input.mentionedListings } : {}) }, empty: items.length === 0 };
      },
    },
  ],
  actions: {},
  variants: NO_VARIANTS,
  limits: { maxBytes: 16_384 },
  fallback: (props) => `${props.items.length} listings: ${props.items.map((i) => i.title).join(", ")}`,
  replay: (props) => `${props.items.length} listings`,
  merge: (current, incoming) => ({ ...current, items: [...current.items, ...incoming.items] }),
});

export const tableProps = z.object({ columns: z.array(z.string()), rows: z.array(z.array(z.union([z.string(), z.number()]))) });
export const tableSpec = defineComponent<z.infer<typeof tableProps>>({
  id: "data-table",
  version: 1,
  title: TITLES,
  whenToUse: "Any tool result with a table.",
  props: tableProps,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [{ tool: ANY_TOOL, present: (input) => (input.result?.table ? { props: input.result.table } : null) }],
  actions: {},
  variants: NO_VARIANTS,
  limits: { maxBytes: 16_384 },
  fallback: (props) => `${props.rows.length} rows`,
  replay: (props) => `${props.rows.length} rows`,
});

export const cardProps = z.object({ approvalId: z.string(), title: z.string() });
export const actionCardSpec = defineComponent<z.infer<typeof cardProps>>({
  id: "action-card",
  version: 1,
  title: TITLES,
  whenToUse: "A prepared change.",
  props: cardProps,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [{ tool: ANY_TOOL, present: (input) => (input.action ? { props: { approvalId: input.action.approvalId, title: input.action.title } } : null) }],
  actions: {},
  variants: NO_VARIANTS,
  limits: { maxBytes: 16_384 },
  fallback: (props) => props.title,
  replay: (props) => props.title,
});

export const chartProps = z.object({ series: z.array(z.object({ name: z.string(), points: z.array(z.number()) })) });
export type ChartProps = z.infer<typeof chartProps>;
export const chartSpec = defineComponent<ChartProps>({
  id: "test-chart",
  version: 1,
  title: TITLES,
  whenToUse: "A trend chart.",
  props: chartProps,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [{ tool: "market_stats_get", default: true, present: (input) => ((input.result?.data as { series?: ChartProps["series"] } | undefined)?.series ? { props: { series: (input.result!.data as ChartProps).series } } : null) }],
  actions: {},
  variants: NO_VARIANTS,
  limits: { maxBytes: 16_384 },
  fallback: (props) => props.series.map((s) => s.name).join(", "),
  replay: (props) => `${props.series.length} series`,
  merge: (current, incoming) => ({ series: [...current.series, ...incoming.series] }),
  autoMerge: true,
});

export const chipsProps = z.object({ chips: z.array(z.string().max(60)).max(3) });
export const chipsSpec = defineComponent<z.infer<typeof chipsProps>, { chips?: string[] }>({
  id: "test-chips",
  version: 1,
  title: TITLES,
  whenToUse: "Suggested next questions.",
  props: chipsProps,
  options: z.object({ chips: z.array(z.string().max(60)).max(3).optional() }),
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [{ tool: "ui_show", present: (_input, options) => (options.chips?.length ? { props: { chips: options.chips } } : null) }],
  actions: {},
  variants: NO_VARIANTS,
  limits: { maxBytes: 2048 },
  fallback: (props) => props.chips.join(" · "),
  replay: (props) => `${props.chips.length} chips`,
});

/** The real follow-ups id: the answer's [[ask: …]] marker becomes this block. */
export const followUpsSpec = defineComponent<z.infer<typeof chipsProps>, { chips?: string[] }>({ ...chipsSpec, id: "follow-ups" });

export const specs = specIndex([cardsSpec, tableSpec, actionCardSpec, chartSpec, chipsSpec, followUpsSpec]);

// ---------------------------------------------------------------- stubs

export function completion(text: string): AiCompletionResult {
  return { text, usage: { promptTokens: 10, completionTokens: 5, estimated: false }, costUsd: 0, pricingKnown: true, model: "stub", providerId: "stub", providerLabel: "Stub", latencyMs: 1, usageLogId: null };
}

/** The model's replies in order; every call's wire messages are kept for assertions. */
export function scriptedModel(replies: string[]) {
  const calls: RunAiCompletionOptions[] = [];
  const complete = async (options: RunAiCompletionOptions) => {
    calls.push({ ...options, messages: options.messages?.map((m) => ({ ...m })) });
    return completion(replies[calls.length - 1] ?? "That is all for now.");
  };
  return { complete, calls };
}

export function callStep(tool: string, args: Record<string, unknown>): { intent: string; reason: string; tool: string; args: Record<string, unknown> } {
  const effect = tool === UI_SHOW_TOOL ? "display" : toolByName(tool)?.effect ?? "read";
  return effect === "display"
    ? { intent: "display", reason: "need_ui_result", tool, args }
    : effect === "write"
      ? { intent: "change", reason: "user_commanded_change", tool, args }
      : { intent: "lookup", reason: "need_live_data", tool, args };
}

export const call = (tool: string, args: Record<string, unknown>, view?: unknown) => JSON.stringify({ ...callStep(tool, args), thought: "Looking it up.", ...(view !== undefined ? { view } : {}) });
export const executed = (result: Partial<Extract<GateDecision, { outcome: "EXECUTED" }>["result"]>): GateDecision => ({ outcome: "EXECUTED", result: { summary: "done", ...result } });
export const listings = (...slugs: string[]) => executed({ summary: `${slugs.length} listings`, data: { items: slugs.map((slug) => ({ slug, title: `Title ${slug}` })) } });

export function turnInput(over: Partial<RunChatTurnInput> = {}): RunChatTurnInput {
  return {
    assistant: "MEMBER",
    profile: { name: "PropertyZentra", instructions: "", tools: ["property_search", "market_stats_get"], maxSteps: 6, timeBudgetSec: 120, confirmChanges: "always" },
    role: "USER",
    language: "en",
    history: [],
    userMessage: "Condos in KLCC please",
    userId: "u1",
    userName: "Tester",
    sessionId: "s1",
    creditsLine: "",
    now: new Date("2026-12-07T10:00:00Z"),
    ...over,
  };
}

/** Like the gate: onExecute fires right before the tool runs, and only when it runs (never for a card or a refusal). */
export async function gateStub(input: GateInput, decision: GateDecision): Promise<GateDecision> {
  if (decision.outcome === "EXECUTED") input.onExecute?.();
  return decision;
}

export async function runTurn(replies: string[], decisions: GateDecision[] | ((input: GateInput) => Promise<GateDecision>), over: Partial<RunChatTurnInput> = {}, onEvent?: (event: ChatTurnEvent) => void) {
  const model = scriptedModel(replies);
  const events: ChatTurnEvent[] = [];
  let step = 0;
  const deps: ChatTurnDeps = {
    complete: model.complete,
    runTool: typeof decisions === "function" ? decisions : async (input: GateInput) => gateStub(input, decisions[step++] ?? { outcome: "ERROR", reason: "no stub" }),
    sleep: async () => {},
    specs,
  };
  const result = await runChatTurn({ ...turnInput(over), onProgress: (event) => { events.push(event); onEvent?.(event); } }, deps);
  return { result, events, calls: model.calls };
}

export const types = (events: ChatTurnEvent[]) => events.map((e) => e.type).filter((t) => t !== "reasoning_delta");
export const blockEvents = (events: ChatTurnEvent[]) => events.filter((e): e is Extract<ChatTurnEvent, { type: `block_${string}` }> => e.type.startsWith("block_"));
