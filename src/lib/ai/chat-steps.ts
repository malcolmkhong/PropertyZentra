/**
 * Tool steps of a chat turn (split from chat-engine.ts): the step record before the call (title,
 * thought, secret-masked args), the record after the gate's decision (result, card, refusal), and
 * the rules of a parallel batch ({"calls": […]}, GENUI-DESIGN.md Phase 4 extra 1): at most
 * MAX_PARALLEL_CALLS calls, reads only — a change or an extra call is refused with a reason the
 * model can act on, the other calls still run. `ui_show` (model-only GenUI blocks, re-showing a
 * block of the previous reply) is a step too, run by the engine's block builder, never by the gate.
 */
import { toolByName } from "@/lib/ai/tools/catalog";
import type { GateDecision } from "@/lib/ai/tools/gate";
import { maskSecrets, secretArgValues } from "@/lib/ai/tools/executors";
import { pageLabelFor } from "@/lib/ai/page-links";
import { MAX_PARALLEL_CALLS, callKey, type ParsedToolCall } from "@/lib/ai/chat-protocol";
import { UI_SHOW_TOOL } from "@/lib/genui/types";
import type { ChatToolRecord } from "@/lib/ai/chat-engine";

/** Title of a `ui_show` step in the thought process. */
const UI_SHOW_TITLE = "Show on screen";

/** A `ui_show` step: it shows something, it neither looks anything up nor changes anything (honesty guard). */
export function isUiShowStep(record: ChatToolRecord): boolean {
  return record.tool === UI_SHOW_TOOL;
}

/** Model-only components a `ui_show` without "component" means, by the key it carries (the component's whenToUse shorthand). */
const UI_SHOW_SHORTHAND: readonly { key: string; component: string; options: readonly string[] }[] = [
  { key: "tool", component: "action-form", options: ["tool", "values", "title"] },
  { key: "chips", component: "follow-ups", options: ["chips"] },
  { key: "slots", component: "slot-picker", options: ["slots", "propertyId", "propertyTitle", "date", "mode", "appointmentId"] },
];

/**
 * A `ui_show` call in its full form {"component", "options"}: the shorthands {tool, values, title}
 * (action-form) and {chips} (follow-ups), and option keys put next to "component" instead of inside
 * "options", are moved where the registry reads them. Other calls are returned unchanged.
 */
export function uiShowCall(call: ParsedToolCall): ParsedToolCall {
  if (call.tool !== UI_SHOW_TOOL || typeof call.args.block === "string") return call;
  const { component, options, ...rest } = call.args as { component?: unknown; options?: unknown } & Record<string, unknown>;
  const shorthand = UI_SHOW_SHORTHAND.find((entry) => (component === undefined ? rest[entry.key] !== undefined : component === entry.component));
  if (!shorthand) return call;
  const loose = Object.fromEntries(shorthand.options.filter((key) => rest[key] !== undefined).map((key) => [key, rest[key]]));
  if (Object.keys(loose).length === 0 && component !== undefined) return call;
  const given = typeof options === "object" && options !== null && !Array.isArray(options) ? (options as Record<string, unknown>) : {};
  return { ...call, args: { component: shorthand.component, options: { ...loose, ...given } } };
}

/** The record of a step about to run; the call's secret argument values join `secrets`. */
export function stepRecord(call: ParsedToolCall, secrets: string[]): ChatToolRecord {
  const def = toolByName(call.tool);
  const argSecrets = secretArgValues(call.args, def?.secretArgs);
  secrets.push(...argSecrets);
  const title = call.tool === UI_SHOW_TOOL ? UI_SHOW_TITLE : (def?.title ?? "Action not available");
  const record: ChatToolRecord = { tool: call.tool, title, ...(def ? { catalogId: def.catalogId } : {}), input: maskSecrets(call.args, argSecrets) };
  if (call.thought) record.thought = maskSecrets(call.thought, secrets);
  return record;
}

/** The gate's decision written on the step record (result secrets join `secrets`). */
export function recordDecision(record: ChatToolRecord, decision: GateDecision, secrets: string[]): void {
  if (decision.outcome === "EXECUTED") {
    secrets.push(...(decision.result.secrets ?? []));
    record.summary = decision.result.summary;
    record.output = decision.result.data ?? decision.result.summary;
    // NEW6: a list with no rows has no table (the result line says "No …")
    if (decision.result.table?.rows.length) record.table = decision.result.table;
    record.images = decision.result.images;
    record.link = decision.result.link;
    const linkLabel = pageLabelFor(record.link);
    if (linkLabel) record.linkLabel = linkLabel;
    if (decision.result.running) record.running = true;
  } else if (decision.outcome === "PENDING_APPROVAL" || decision.outcome === "PROPOSED") {
    // not the end of the turn: the model continues with the other steps
    if (decision.outcome === "PENDING_APPROVAL") record.pending = true;
    record.approvalId = decision.proposal.approvalId;
    record.action = decision.proposal;
    record.summary = decision.message;
  } else {
    if (decision.outcome === "FORBIDDEN") record.forbidden = true;
    record.error = decision.reason;
  }
}

/**
 * Why a call of a parallel batch does not run (null = it runs): only the first MAX_PARALLEL_CALLS
 * calls, and only reads — a change is never made in a batch (it may need the user's review card).
 * Unknown tools pass through: the gate refuses them in plain words.
 */
export function batchRefusals(calls: readonly ParsedToolCall[]): (string | null)[] {
  if (calls.length === 1) return [null];
  const keys = calls.map((call) => callKey(call.tool, call.args));
  return calls.map((call, index) => {
    if (index >= MAX_PARALLEL_CALLS) return `Not run: a batch runs at most ${MAX_PARALLEL_CALLS} look-ups at once. Call ${call.tool} again in the next step.`;
    const def = toolByName(call.tool);
    if (def && def.effect !== "read") return `Not run: "${def.title}" changes data, and changes never run in a parallel batch. Call ${call.tool} on its own in the next step.`;
    if (keys.indexOf(keys[index]) < index) return `Not run: the same look-up is call ${keys.indexOf(keys[index]) + 1} of this batch.`;
    return null;
  });
}

/** Look-ups of one message that found nothing before the model is told to stop guessing and answer or ask. */
export const EMPTY_LOOKUPS_BEFORE_ASKING = 3;

/** The outcome of a look-up already done in this message (same tool, same arguments): not run again, no second block. */
export function repeatedLookup(step: number, alias: string | undefined, ran = false): Extract<GateDecision, { outcome: "EXECUTED" }> {
  const what = ran ? `Exactly the same result as step ${step + 1} of this message` : `Same look-up as step ${step + 1} of this message, so it was not run again: that result is unchanged`;
  return { outcome: "EXECUTED", result: { summary: `${what}${alias ? ` and already on screen as ${alias}` : ""}. Use it to answer, or ask the user.` } };
}

/** The step looked something up and found nothing (an empty block, or a "No …" / "0 …" result). */
export function foundNothing(record: ChatToolRecord, emptyBlock: boolean): boolean {
  if (record.error || record.action || isUiShowStep(record) || toolByName(record.tool)?.effect !== "read") return false;
  return emptyBlock || /^(?:No |None |Nothing |0 |Found 0\b|There (?:are|is) no )/i.test((record.summary ?? "").trim());
}

/** Look-ups in one message after which every further result tells the model to answer (qa-roles C3-3: 19 steps, 217 s). */
export const LOOKUPS_BEFORE_ANSWERING = 6;

/** Told with each look-up result from LOOKUPS_BEFORE_ANSWERING on. */
export function answerNowHint(count: number): string {
  return `[PLATFORM: ${count} look-ups in this message. You have enough: answer now with what you found; look up more only if one key fact is missing.]`;
}

/** Told with every further empty look-up once EMPTY_LOOKUPS_BEFORE_ASKING of them found nothing. */
export function stopSearchingHint(count: number): string {
  return `[PLATFORM: ${count} look-ups in this message found nothing. Stop trying new search terms: answer with what you found, or ask the user ONE specific question (e.g. the exact name).]`;
}
