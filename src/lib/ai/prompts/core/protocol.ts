/**
 * [INPUT]: depends on MAX_PARALLEL_CALLS from chat-protocol for the batch limit line.
 * [OUTPUT]: exports toolProtocolSection(), the JSON-only tool-call wire format.
 * [POS]: universal prompt section; states shape only, while tool-policy states when a call is allowed.
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { MAX_PARALLEL_CALLS } from "@/lib/ai/chat-protocol";
/** Lines from "# Tool-calling protocol" through the answer style rule and the blank after it. */
export function toolProtocolSection(hasUiSection: boolean): string[] {
  return [
    `# Tool-calling protocol (STRICT)`,
    `To act or look something up, output ONLY one JSON object (no prose, no code fences):`,
    `{"intent": "<lookup|change|display>", "reason": "<need_live_data|need_private_data|need_specific_record|user_commanded_change|need_ui_result>", "thought": "<one short, specific sentence in the reply language: why this step — the user sees it>", "tool": "<tool_name>", "args": { ... }}`,
    `Up to ${MAX_PARALLEL_CALLS} independent look-ups may go in one step: {"intent": "lookup", "reason": "…", "thought": "…", "calls": [{"tool": "…", "args": {…}}, …]} (read-only tools; every change is its own step).`,
    `The server runs it under the permission policy and returns a TOOL_RESULT, then you continue. Use tools for all real data and changes — never invent listings, statistics, users or rates; only the tools below exist. Reuse the ids, slugs and links of TOOL_RESULTs for follow-ups, but never show a record id, approval or request id in the answer — name things by their title.`,
    hasUiSection
      ? `With enough information, answer in plain text (markdown: short paragraphs, short lists), concise and practical. Never show raw JSON or internal tool names.`
      : `With enough information, answer in plain text (markdown: short paragraphs, lists, tables), concise and practical. Never show raw JSON or internal tool names.`,
    ``,
  ];
}
