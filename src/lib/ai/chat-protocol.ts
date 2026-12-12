/**
 * The chat dock's text protocol with the model: a step is ONE JSON tool call
 * {"thought": "why", "tool": "name", "args": {...}, "view": {...}} ("thought" and "view" optional),
 * or a batch of independent read calls {"thought": "why", "calls": [{"tool", "args", "view"?}, …]}
 * (the engine runs at most MAX_PARALLEL_CALLS, reads only); anything else is the final answer.
 * Parsing is tolerant (code fences, trailing commas, smart quotes, JSON inside prose). `view`
 * (GenUI, src/lib/genui/types.ts ViewRequest) is kept raw here: chat-blocks.ts validates it against
 * the registry, and an invalid view never fails the step.
 */
import type { ToolArgs } from "@/lib/ai/tools/executors";

/** Longest step "thought" kept — it is meant to be one sentence. */
const THOUGHT_MAX_CHARS = 240;
/** Most calls of one parallel batch the engine runs (the rest are refused with a reason). */
export const MAX_PARALLEL_CALLS = 3;

export type ToolIntent = "answer" | "lookup" | "change" | "display" | "clarify" | "refuse";
export type ToolReason = "general_knowledge" | "need_live_data" | "need_private_data" | "need_verified_guidance" | "need_specific_record" | "user_commanded_change" | "need_ui_result";
export type ParsedToolCall = {
  tool: string;
  args: ToolArgs;
  thought?: string;
  /** raw `view` key (validated later) */
  view?: unknown;
  intent?: ToolIntent;
  reason?: ToolReason;
};

/** One model step: one call, or a batch of calls (`calls` keeps every entry; the engine refuses extras). */
export type ParsedModelStep = { thought?: string; intent?: ToolIntent; reason?: ToolReason; calls: ParsedToolCall[] };

type RawCall = { tool?: unknown; args?: unknown; thought?: unknown; view?: unknown; intent?: unknown; reason?: unknown };

function parsedObject(raw: string): (RawCall & { calls?: unknown }) | null {
  const trimmed = stripFence(raw);
  const candidate = trimmed.startsWith("{") ? trimmed : extractJsonObject(trimmed);
  if (!candidate) return null;
  const parsed = safeJson(candidate);
  return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as RawCall & { calls?: unknown }) : null;
}

const INTENTS: readonly ToolIntent[] = ["answer", "lookup", "change", "display", "clarify", "refuse"];
const REASONS: readonly ToolReason[] = ["general_knowledge", "need_live_data", "need_private_data", "need_verified_guidance", "need_specific_record", "user_commanded_change", "need_ui_result"];

function intentOf(raw: unknown): ToolIntent | undefined {
  return typeof raw === "string" && (INTENTS as readonly string[]).includes(raw) ? (raw as ToolIntent) : undefined;
}

function reasonOf(raw: unknown): ToolReason | undefined {
  return typeof raw === "string" && (REASONS as readonly string[]).includes(raw) ? (raw as ToolReason) : undefined;
}

function toCall(raw: unknown, sharedThought?: string, sharedIntent?: ToolIntent, sharedReason?: ToolReason): ParsedToolCall | null {
  const entry = raw as RawCall | null;
  if (!entry || typeof entry !== "object" || typeof entry.tool !== "string" || !entry.tool.trim()) return null;
  const thought = typeof entry.thought === "string" ? clip(entry.thought, THOUGHT_MAX_CHARS) : sharedThought;
  const intent = intentOf(entry.intent) ?? sharedIntent;
  const reason = reasonOf(entry.reason) ?? sharedReason;
  const rawArgs = (typeof entry.args === "object" && entry.args !== null && !Array.isArray(entry.args) ? entry.args : {}) as ToolArgs;
  // models sometimes nest the GenUI key in the args ({"args": {…, "view": "none"}}): no tool has a "view" argument
  const { view: nestedView, ...args } = rawArgs;
  const view = withIntoOnTop(entry.view ?? nestedView ?? undefined);
  return {
    tool: entry.tool.trim(),
    args,
    ...(thought ? { thought } : {}),
    ...(view !== undefined ? { view } : {}),
    ...(intent ? { intent } : {}),
    ...(reason ? { reason } : {}),
  };
}

/** A single tool call (a batch is not a single call: null). */
export function parseToolCall(raw: string): ParsedToolCall | null {
  const parsed = parsedObject(raw);
  return parsed ? toCall(parsed) : null;
}

/** The model's step: a single call or a `calls` batch; null for an answer (or unparseable JSON). */
export function parseModelStep(raw: string): ParsedModelStep | null {
  const parsed = parsedObject(raw);
  if (!parsed) return null;
  const thought = typeof parsed.thought === "string" ? clip(parsed.thought, THOUGHT_MAX_CHARS) : undefined;
  const intent = intentOf(parsed.intent);
  const reason = reasonOf(parsed.reason);
  if (Array.isArray(parsed.calls)) {
    const calls = parsed.calls.map((entry) => toCall(entry, thought, intent, reason)).filter((call): call is ParsedToolCall => call !== null);
    return calls.length > 0 ? { ...(thought ? { thought } : {}), ...(intent ? { intent } : {}), ...(reason ? { reason } : {}), calls } : null;
  }
  const call = toCall(parsed);
  return call ? {
    ...(call.thought ? { thought: call.thought } : {}),
    ...(call.intent ? { intent: call.intent } : {}),
    ...(call.reason ? { reason: call.reason } : {}),
    calls: [call],
  } : null;
}

/** Longest answer text that may only announce the call the model left in its reasoning. */
const ANNOUNCEMENT_MAX_CHARS = 400;

/**
 * The tool call a model wrote into its reasoning channel instead of the answer, when the answer is
 * only a short announcement ("I'll pull the figures for both areas."): the last call object of the
 * reasoning. A question or a longer answer is an answer, never replaced.
 */
export function stepInReasoning(text: string, reasoning: string | undefined): ParsedModelStep | null {
  const answer = text.trim();
  if (!reasoning || answer.length > ANNOUNCEMENT_MAX_CHARS || /[?？]/.test(answer)) return null;
  // the last top-level call object (a batch's inner calls are part of it)
  let step: ParsedModelStep | null = null;
  let end = -1;
  for (const match of reasoning.matchAll(/\{\s*"(?:thought|tool|calls)"\s*:/g)) {
    if (match.index < end) continue;
    const object = extractJsonObject(reasoning.slice(match.index));
    const parsed = object ? parseModelStep(object) : null;
    if (!object || !parsed) continue;
    step = parsed;
    end = match.index + object.length;
  }
  return step;
}

/** A block the answer text asked for with protocol JSON ({"component": …} / {"view": {…}}). */
export type AnswerView = { component: string; options?: unknown; into?: string };

function viewOf(value: unknown): AnswerView | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const candidate = (value as { view?: unknown }).view ?? value;
  if (typeof candidate !== "object" || candidate === null) return null;
  const { component, options, into } = candidate as { component?: unknown; options?: unknown; into?: unknown };
  if (typeof component !== "string" || !component.trim() || "tool" in value) return null;
  return { component: component.trim(), ...(options !== undefined ? { options } : {}), ...(typeof into === "string" ? { into } : {}) };
}

/**
 * Protocol JSON the model wrote INTO its answer ("…in the calculator below. {"component":
 * "loan-calculator", "options": {…}}") is never shown (qa-roles C3-6): the objects are taken out and
 * returned, so the engine can show the block the answer talks about.
 */
export function answerViews(text: string): { text: string; views: AnswerView[] } {
  if (!text.includes('"component"')) return { text, views: [] };
  const views: AnswerView[] = [];
  let rest = text;
  let from = 0;
  for (;;) {
    const start = rest.indexOf("{", from);
    if (start < 0) break;
    const object = extractJsonObject(rest.slice(start));
    if (!object) break;
    const view = viewOf(safeJson(object));
    if (view) {
      views.push(view);
      rest = rest.slice(0, start) + rest.slice(start + object.length);
      from = start;
    } else from = start + object.length; // another JSON object (a tool call): its inner objects are no views
  }
  if (views.length === 0) return { text, views };
  return { text: rest.replace(/```[a-z]*\s*```/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim(), views };
}

/** A tool call as a stable key (sorted argument keys): the same look-up twice in one message is recognised (qa-genui c1_09, qa-admin AI-4). */
export function callKey(tool: string, args: ToolArgs): string {
  const sorted = (value: unknown): unknown =>
    Array.isArray(value) ? value.map(sorted) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, sorted(v)])) : value;
  return `${tool}|${JSON.stringify(sorted(args))}`;
}

/** A view whose "into" was put inside its options ({"options": {"into": "b1"}}) gets it back on top, where the registry reads it. */
function withIntoOnTop(view: unknown): unknown {
  if (typeof view !== "object" || view === null || Array.isArray(view)) return view;
  const { options, ...rest } = view as { options?: unknown; into?: unknown };
  if (rest.into !== undefined || typeof options !== "object" || options === null || !("into" in options)) return view;
  const { into, ...otherOptions } = options as Record<string, unknown>;
  return { ...rest, into, ...(Object.keys(otherOptions).length > 0 ? { options: otherOptions } : {}) };
}

/** JSON.parse with tolerant cleanups (trailing commas, smart quotes). */
function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    const cleaned = text
      .replace(/,\s*([}\]])/g, "$1")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2018\u2019]/g, "'");
    try {
      return JSON.parse(cleaned);
    } catch {
      return null;
    }
  }
}

function extractJsonObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

/** Trimmed text cut to `max` characters, with an ellipsis when it was longer. */
export function clip(text: string, max: number): string {
  const trimmed = text.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max - 1).trimEnd()}…` : trimmed;
}

/** The text without a code fence around it. */
export function stripFence(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith("```")) {
    const withoutFence = trimmed.replace(/^```[a-z]*\n?/, "").replace(/```\s*$/, "").trim();
    if (withoutFence) return withoutFence;
  }
  return trimmed;
}

/** Heuristic: the model tried to call a tool but the JSON was unparseable. */
export function looksLikeToolCallJson(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.startsWith("{") && trimmed.length < 2000 && /"(?:tool|calls)"\s*:/.test(trimmed);
}

/** A model step as the history replays it: the single call compacted, or the batch with each call compacted. */
export function compactModelStep(step: ParsedModelStep): string {
  const meta = {
    ...(step.thought ? { thought: clip(step.thought, 120) } : {}),
    ...(step.intent ? { intent: step.intent } : {}),
    ...(step.reason ? { reason: step.reason } : {}),
  };
  if (step.calls.length === 1) return JSON.stringify({ ...meta, ...JSON.parse(compactToolCall(step.calls[0].tool, step.calls[0].args)) as Record<string, unknown> });
  const calls = step.calls.map((call) => JSON.parse(compactToolCall(call.tool, call.args)) as unknown);
  return JSON.stringify({ ...meta, calls });
}

/**
 * The tool call as the model would write it, for the conversation history: arguments compacted
 * (long strings cut, at most 12 keys) so a replayed step stays small and still valid JSON.
 */
export function compactToolCall(tool: string, args: ToolArgs | undefined, thought?: string): string {
  const compactArgs: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args ?? {}).slice(0, 12)) {
    compactArgs[key] = typeof value === "string" ? clip(value, 120) : value !== null && typeof value === "object" ? clip(JSON.stringify(value), 120) : value;
  }
  return JSON.stringify({ ...(thought ? { thought: clip(thought, 120) } : {}), tool, args: compactArgs });
}

/** A result or error text as people read it: without record ids, slugs and internal keys ("(id cmx…, slug …)", "(run cmx…)", "· id cmx…"). */
export function withoutIds(text: string): string {
  return text
    .replace(/\s*\((?:id|approval id|card|run|run id) [^()]*\)/gi, "")
    .replace(/\s*·\s*(?:id|slug) \S+/gi, "")
    .replace(/,?\s*\bslug [a-z0-9-]+/gi, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}
