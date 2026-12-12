/**
 * The GenUI section of an assistant's system prompt (GENUI-DESIGN.md §3.1, §3.2, §3.5): results
 * are already on the user's screen as blocks, so the answer gives the takeaway instead of retyping
 * them; the optional `view` key of a tool call; and ONE line per component reachable with this
 * assistant's enabled tools and actor role (§4.2: a member prompt never mentions admin components).
 *
 * Kept short (owner decision 6: prompt growth only while credits stay within +10 %): a component
 * shown automatically needs no "when to use" text — only its tools ("on request" for its other
 * tools) and options; a component the model must choose (never automatic) gets its `whenToUse`
 * line; one the model never names (automatic for every tool, no option but the title) gets no line.
 * Placement: blocks without an anchor are drawn after the answer ("below"); anchors are preferred.
 * Follow-up chips: the answer's [[ask: …]] marker. Built from the registry, so a new component
 * needs no prompt edit. Empty when no component is reachable (the prompt is then exactly as before
 * GenUI). Pure.
 */
import type { ActorRole } from "@/lib/ai/assistants/types";
import { componentAllowedFor, componentSpec, componentsForAssistant } from "@/lib/genui/registry";
import { ACTION_CARD_COMPONENT, ANY_TOOL, DATA_TABLE_COMPONENT, UI_SHOW_TOOL, type AnyComponentSpec, type ComponentSource } from "@/lib/genui/types";

/** Model-only chips: asked for with the answer's [[ask: …]] marker instead of a ui_show step. */
const FOLLOW_UPS_COMPONENT = "follow-ups";
/** Most tool names listed per component line (the rest are summarised). */
const TOOLS_PER_LINE = 4;
/** Most enum values listed for one option. */
const ENUM_VALUES = 4;

/** Components the model may name in `view` for this assistant (action cards are never chosen by the model). */
export function promptComponents(role: ActorRole, enabledTools: readonly string[]): AnyComponentSpec[] {
  const reachable = componentsForAssistant(role, enabledTools);
  const table = componentSpec(DATA_TABLE_COMPONENT);
  const all = table && componentAllowedFor(table, role) && !reachable.includes(table) ? [table, ...reachable] : reachable;
  return all.filter((spec) => spec.id !== ACTION_CARD_COMPONENT);
}

/** The spec's sources this assistant can use (role-filtered; specific tools only when enabled). */
function usableSources(spec: AnyComponentSpec, role: ActorRole, enabled: ReadonlySet<string>): ComponentSource<unknown, unknown>[] {
  return spec.sources.filter((source) => (!source.roles || source.roles.includes(role)) && (source.tool === ANY_TOOL || source.tool === UI_SHOW_TOOL || enabled.has(source.tool)));
}

/** "property_search, my_listings" ("any tool with a table" for wildcard sources). */
function toolList(sources: readonly ComponentSource<unknown, unknown>[]): string {
  if (sources.some((source) => source.tool === ANY_TOOL)) return "any tool with a table";
  const names = [...new Set(sources.map((source) => source.tool))];
  return names.length > TOOLS_PER_LINE ? `${names.slice(0, TOOLS_PER_LINE).join("/")} +${names.length - TOOLS_PER_LINE}` : names.join("/");
}

/** zod schema node without optional / default / nullable wrappers. */
function unwrapped(schema: unknown): unknown {
  let node = schema as { unwrap?: () => unknown; removeDefault?: () => unknown } | undefined;
  for (let i = 0; i < 4 && node; i++) {
    const next = node.removeDefault?.() ?? node.unwrap?.();
    if (!next || next === node) break;
    node = next as typeof node;
  }
  return node;
}

/** "metric (price|psf), tab" — option names of the spec's zod object schema, with short enums (title is said once for all; names its whenToUse line already gives are left out). */
function optionHint(spec: AnyComponentSpec, whenToUse = ""): string {
  const shape = (spec.options as { shape?: Record<string, unknown> } | undefined)?.shape;
  if (!shape || typeof shape !== "object") return "";
  return Object.entries(shape)
    .filter(([name]) => name !== "title" && !new RegExp(`\\b${name}\\b`).test(whenToUse))
    .map(([name, schema]) => {
      const values = (unwrapped(schema) as { options?: unknown } | undefined)?.options;
      return Array.isArray(values) && values.length <= ENUM_VALUES && values.every((v) => typeof v === "string" || typeof v === "number") ? `${name} (${values.join("|")})` : name;
    })
    .join(", ");
}

/** One component line: its tools (automatic ones first, then "on request"), why to choose it when it is never automatic, its options. */
function componentLine(spec: AnyComponentSpec, sources: readonly ComponentSource<unknown, unknown>[]): string {
  const automatic = sources.filter((source) => source.default === true || source.tool === ANY_TOOL);
  // a component the model has to choose gets its "when to use" line; an automatic one needs none
  const whenToUse = automatic.length > 0 ? "" : spec.whenToUse.trim();
  const options = optionHint(spec, whenToUse);
  const optionText = options ? ` Options: ${options}.` : "";
  if (sources.every((source) => source.tool === UI_SHOW_TOOL)) {
    const call = whenToUse.includes(UI_SHOW_TOOL) ? "" : `{"tool": "${UI_SHOW_TOOL}", "args": {"component": "${spec.id}", "options": {…}}}. `;
    return `- ${spec.id}: ${call}${whenToUse}${optionText}`;
  }
  const onRequest = sources.filter((source) => !automatic.includes(source));
  const tools = [...(automatic.length > 0 ? [`${toolList(automatic)}*`] : []), ...(onRequest.length > 0 ? [toolList(onRequest)] : [])].join(", ");
  return `- ${spec.id}: ${tools}.${whenToUse ? ` ${whenToUse}` : ""}${optionText}`;
}

/**
 * Components the model never has to name are left out: shown automatically for all their tools,
 * no option but a title (run-progress, file-download …). The follow-ups chips have their own,
 * shorter syntax ([[ask: …]], chat-blocks.ts).
 */
function worthALine(spec: AnyComponentSpec, sources: readonly ComponentSource<unknown, unknown>[]): boolean {
  if (sources.length === 0 || spec.id === FOLLOW_UPS_COMPONENT) return false;
  const choosable = sources.some((source) => source.default !== true && source.tool !== ANY_TOOL);
  return choosable || optionHint(spec) !== "";
}

/** The prompt lines; "" when the assistant reaches no component. */
export function uiPromptSection(role: ActorRole, enabledTools: readonly string[], components: readonly AnyComponentSpec[] = promptComponents(role, enabledTools)): string {
  if (components.length === 0) return "";
  const enabled = new Set(enabledTools);
  const reachable = components.map((spec) => ({ spec, sources: usableSources(spec, role, enabled) })).filter(({ sources }) => sources.length > 0);
  if (reachable.length === 0) return "";
  const lines = reachable.flatMap(({ spec, sources }) => (worthALine(spec, sources) ? [componentLine(spec, sources)] : []));
  const chips = reachable.some(({ spec }) => spec.id === FOLLOW_UPS_COMPONENT);
  return [
    `# Blocks`,
    `Results marked [shown to the user as b1 …] are on screen: never repeat their rows or figures; give the takeaway (at most ~120 words unless asked for detail — one short line per item, ≤ 3 items by title; "cheapest" / "most expensive" only after checking every row). Never write block JSON in the answer.`,
    `Blocks appear BELOW the answer (cards of prepared changes above): say "below", or put [[b1]] on its own line where b1 belongs.`,
    `"view" next to "args" if the automatic block does not fit: {"component":"<id>","options":{…}} · {"component":"<id>","into":"b1"} (add to b1, same component, also of your previous reply) · "none". Any component takes options.title. ${UI_SHOW_TOOL} {"block":"b1"} re-shows a block of your previous reply.`,
    ...(chips ? [`If a next question is natural, end with [[ask: q1 | q2]]: what the USER would ask you next, in their words (≤ 3, ≤ 60 chars, reply language).`] : []),
    ...(lines.length > 0 ? [`Components (* = automatic):`, ...lines] : []),
  ].join("\n");
}
