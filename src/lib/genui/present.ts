/**
 * GenUI presenter pipeline (GENUI-DESIGN.md §3.1, §3.5) — pure and client-safe; the engine's block
 * builder (src/lib/ai/chat-blocks.ts) and the legacy adapter use it.
 *
 *   tool call ─► resolveView (model's `view` or the tool's default)  ─► skeletonFor (block_start)
 *   gate decision ─► present: presenter → zod → size cap → maskSecrets → fallback text
 *
 * Rules: props come only from the step's tool result (or the confirmation card); an invalid `view`
 * never fails a step (the default is used, `fallback`/`uiFallback` → `ui_fallback` check); a result
 * a component cannot show falls back to `data-table` when it has a table, else no block; results of
 * tools that return secrets are never shown; nothing here throws.
 */
import { maskSecrets, type ToolArgs } from "@/lib/ai/tools/executors/types";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import type { ActorRole } from "@/lib/ai/assistants/types";
import { componentAllowedFor, componentSource, componentSpec, componentsForTool, defaultComponentForTool } from "@/lib/genui/registry";
import {
  ANY_TOOL,
  ACTION_CARD_COMPONENT,
  BLOCK_ID_PREFIX,
  DATA_TABLE_COMPONENT,
  GENUI_LIMITS,
  VIEW_NONE,
  isBlockAlias,
  isComponentId,
  type AnyComponentSpec,
  type ComponentSource,
  type PresentInput,
  type ReplyUiMeta,
} from "@/lib/genui/types";

/** Tools whose executed result carries a secret (new API key, temporary password): shown only in the Done card. */
export const SECRET_RESULT_TOOLS: readonly string[] = ["api_key_create", "user_create"];

/** The spec lookups the pipeline needs (the registry by default; tests pass their own list via specIndex). */
export type SpecIndex = {
  byId(id: string): AnyComponentSpec | undefined;
  defaultForTool(tool: string, role: ActorRole): AnyComponentSpec | undefined;
  /** every component bound to `tool` for this role, in registry order (wildcard sources not included) */
  forTool(tool: string, role: ActorRole): AnyComponentSpec[];
};

export const REGISTRY_SPECS: SpecIndex = { byId: componentSpec, defaultForTool: defaultComponentForTool, forTool: componentsForTool };

export function specIndex(specs: readonly AnyComponentSpec[]): SpecIndex {
  const byId = new Map(specs.map((spec) => [spec.id, spec]));
  return {
    byId: (id) => byId.get(id),
    defaultForTool: (tool, role) => specs.find((spec) => componentSource(spec, tool, role)?.default === true),
    forTool: (tool, role) => specs.filter((spec) => componentSource(spec, tool, role) !== undefined),
  };
}

/** How a tool step will be shown, decided when the step starts. */
export type ViewChoice =
  | { kind: "none" }
  /** no specific component: decided by `present` (data-table for a table, action-card for a prepared change) */
  | { kind: "default" }
  | { kind: "component"; spec: AnyComponentSpec; options: unknown; into?: string; requested: boolean };

/** A block's content as presented (the builder adds id, alias, seq, rev, owner). */
export type PresentedBlock = {
  spec: AnyComponentSpec;
  props: unknown;
  status: "ready" | "empty";
  fallback: string;
  /** the model's requested component could not show the result; a fallback component did */
  uiFallback?: true;
};

type AnySource = ComponentSource<unknown, unknown>;

/** The spec's binding for `tool` (exact tool first, then its wildcard source), when the role may get it. */
export function sourceFor(spec: AnyComponentSpec, tool: string, role: ActorRole): AnySource | undefined {
  const exact = componentSource(spec, tool, role);
  if (exact || !componentAllowedFor(spec, role)) return exact;
  return spec.sources.find((source) => source.tool === ANY_TOOL && (!source.roles || source.roles.includes(role)));
}

/** The spec's options when the model set none (its options schema applied to {}). */
export function defaultOptions(spec: AnyComponentSpec): unknown {
  const parsed = spec.options?.safeParse({});
  return parsed?.success ? parsed.data : {};
}

/** UTF-8 size of a value's JSON. */
export function jsonBytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value) ?? "").length;
}

function defaultChoice(tool: string, role: ActorRole, specs: SpecIndex): ViewChoice {
  const spec = specs.defaultForTool(tool, role);
  return spec ? { kind: "component", spec, options: defaultOptions(spec), requested: false } : { kind: "default" };
}

function requestedChoice(tool: string, role: ActorRole, view: unknown, specs: SpecIndex): ViewChoice | null {
  if (typeof view !== "object" || view === null || Array.isArray(view)) return null;
  const { component, options, into } = view as { component?: unknown; options?: unknown; into?: unknown };
  if (!isComponentId(component) || component === ACTION_CARD_COMPONENT) return null;
  const spec = specs.byId(component);
  if (!spec || !sourceFor(spec, tool, role)) return null;
  if (into !== undefined && !isBlockAlias(into)) return null;
  let parsedOptions: unknown = defaultOptions(spec);
  if (spec.options && options !== undefined) {
    const parsed = spec.options.safeParse(options);
    if (!parsed.success) return null;
    parsedOptions = parsed.data;
  }
  return { kind: "component", spec, options: parsedOptions, requested: true, ...(typeof into === "string" ? { into } : {}) };
}

/**
 * The component of a tool step from the call's raw `view` key: none / the model's valid choice /
 * the tool's default. `fallback` is set when the model asked for something invalid (→ ui_fallback).
 * Model-only components: resolveView(UI_SHOW_TOOL, role, { component: args.component, options: args.options }).
 */
export function resolveView(tool: string, role: ActorRole, view: unknown, specs: SpecIndex = REGISTRY_SPECS): ViewChoice & { fallback?: true } {
  if (view === undefined || view === null) return defaultChoice(tool, role, specs);
  if (view === VIEW_NONE) return { kind: "none" };
  return requestedChoice(tool, role, view, specs) ?? { ...defaultChoice(tool, role, specs), fallback: true };
}

/** Skeleton props for block_start from the call's args ({ expected: 8 }), checked with props.partial(); null = none. */
export function skeletonFor(spec: AnyComponentSpec, tool: string, args: ToolArgs, options: unknown): Record<string, unknown> | null {
  const source = spec.sources.find((s) => s.tool === tool) ?? spec.sources.find((s) => s.tool === ANY_TOOL);
  if (!source?.skeleton) return null;
  try {
    const parsed = spec.props.partial().safeParse(source.skeleton(args, options ?? {}));
    return parsed.success && typeof parsed.data === "object" && parsed.data !== null ? (parsed.data as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function propsCap(spec: AnyComponentSpec): number {
  return Math.min(spec.limits.maxBytes || GENUI_LIMITS.propsMaxBytes, GENUI_LIMITS.storedPropsMaxBytes);
}

/** Validated, size-capped props → fallback text; null when they fail the schema or the cap. */
function finishProps(spec: AnyComponentSpec, raw: unknown, lang: ChatLanguage, secrets: string[], summary?: string): { props: unknown; fallback: string } | null {
  const parsed = spec.props.safeParse(raw);
  if (!parsed.success) return null;
  const props = maskSecrets(parsed.data, secrets);
  if (jsonBytes(props) > propsCap(spec)) return null;
  let fallback = "";
  try {
    fallback = spec.fallback(props, lang).trim();
  } catch { /* the summary or title below */ }
  return { props, fallback: maskSecrets(fallback || summary?.trim() || spec.title[lang] || spec.id, secrets) };
}

/** Runs one component's presenter on the step; null when it cannot show it. */
function presentWith(spec: AnyComponentSpec | undefined, input: PresentInput, options: unknown, secrets: string[], checkOptions: boolean): PresentedBlock | null {
  if (!spec) return null;
  const source = sourceFor(spec, input.tool, input.role);
  if (!source) return null;
  try {
    if (checkOptions && source.checkOptions && !source.checkOptions(input, options)) return null;
    const out = source.present(input, options);
    if (!out) return null;
    const done = finishProps(spec, out.props, input.language, secrets, input.result?.summary);
    return done ? { spec, ...done, status: out.empty ? "empty" : "ready" } : null;
  } catch {
    return null;
  }
}

function tableBlock(input: PresentInput, secrets: string[], specs: SpecIndex): PresentedBlock | null {
  if (!input.result?.table?.rows.length) return null;
  const spec = specs.byId(DATA_TABLE_COMPONENT);
  return spec ? presentWith(spec, input, defaultOptions(spec), secrets, false) : null;
}

/**
 * The block of one finished tool step (pass EXECUTED / PROPOSED / PENDING_APPROVAL decisions only).
 * PROPOSED / PENDING_APPROVAL → action-card (whatever the view said). EXECUTED → the chosen
 * component; if it cannot show the result: the tool's default (a requested view) or the tool's other
 * components in registry order (the default declined: property_get with `ids` → listing-compare),
 * then data-table; else no block.
 */
export function present(input: PresentInput, choice: ViewChoice, secrets: string[], specs: SpecIndex = REGISTRY_SPECS): PresentedBlock | null {
  if (input.outcome !== "EXECUTED") return input.action ? presentWith(specs.byId(ACTION_CARD_COMPONENT), input, {}, secrets, false) : null;
  if (choice.kind === "none" || !input.result || SECRET_RESULT_TOOLS.includes(input.tool)) return null;
  if (choice.kind === "default") return tableBlock(input, secrets, specs);
  const chosen = presentWith(choice.spec, input, choice.options, secrets, choice.requested);
  if (chosen) return chosen;
  // the model's choice failed (its options too): the tool's default with default options; the default
  // declined: the tool's other components; then the table
  const fallbackSpecs = choice.requested
    ? [specs.defaultForTool(input.tool, input.role)]
    : specs.forTool(input.tool, input.role).filter((spec) => spec.id !== choice.spec.id);
  let shown: PresentedBlock | null = null;
  for (const spec of fallbackSpecs) shown ??= spec ? presentWith(spec, input, defaultOptions(spec), secrets, false) : null;
  shown ??= choice.spec.id !== DATA_TABLE_COMPONENT ? tableBlock(input, secrets, specs) : null;
  return shown && choice.requested ? { ...shown, uiFallback: true } : shown;
}

/**
 * A later step of the same turn merged into an earlier block (`view.into`): spec.merge, re-validated
 * and capped. Null = the spec cannot merge or the result is invalid / too large (make a separate block).
 */
export function mergeProps(spec: AnyComponentSpec, current: unknown, incoming: unknown, lang: ChatLanguage): { props: unknown; fallback: string } | null {
  if (!spec.merge) return null;
  try {
    return finishProps(spec, spec.merge(current, incoming), lang, []);
  } catch {
    return null;
  }
}

/** A new block id ("blk_" + 32 hex characters), generated at block_start. */
export function newBlockId(): string {
  return `${BLOCK_ID_PREFIX}${globalThis.crypto.randomUUID().replace(/-/g, "")}`;
}

/** meta.ui of a stored reply with blocks (order + marker). */
export function replyUiMeta(blocks: readonly { id: string }[]): ReplyUiMeta {
  return { v: 1, blocks: blocks.map((block) => block.id) };
}
