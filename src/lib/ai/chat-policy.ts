/**
 * [INPUT]: depends on ParsedModelStep and tool effect metadata from chat-protocol/tools catalog.
 * [OUTPUT]: exports toolPolicyProblem(), a runtime check for intent/reason before tool execution.
 * [POS]: engine guard between JSON parsing and the permission gate; blocks senseless tool triggers.
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { UI_SHOW_TOOL } from "@/lib/genui/types";
import { toolByName } from "@/lib/ai/tools/catalog";
import type { ParsedModelStep } from "@/lib/ai/chat-protocol";

const LOOKUP_REASONS = new Set(["need_live_data", "need_private_data", "need_verified_guidance", "need_specific_record"]);

/** Why this tool step is not allowed to run; null means the decision is valid. */
export function toolPolicyProblem(step: ParsedModelStep): string | null {
  if (!step.intent || !step.reason) return "Every tool step needs intent and reason.";
  const tools = step.calls.map((call) => call.tool);
  if (tools.includes(UI_SHOW_TOOL)) {
    if (step.intent !== "display" || step.reason !== "need_ui_result") return "ui_show requires intent=display and reason=need_ui_result.";
    if (step.calls.length !== 1 || tools.length !== 1) return "ui_show must be its own step.";
    return null;
  }
  if (step.intent === "answer" || step.intent === "clarify" || step.intent === "refuse") return "No tool call is allowed with this intent; answer in plain text.";
  if (step.intent === "lookup") {
    if (!LOOKUP_REASONS.has(step.reason)) return "lookup requires need_live_data, need_private_data, need_verified_guidance or need_specific_record.";
    // Multi-call batches are refused by batchRefusals() when they contain writes; keep that specific feedback.
    if (step.calls.length === 1 && step.calls.some((call) => toolByName(call.tool)?.effect === "write")) return "lookup cannot call a write tool.";
    return null;
  }
  if (step.intent === "change") {
    if (step.reason === "user_commanded_change") return null;
    if (step.reason === "need_specific_record" && step.calls.every((call) => toolByName(call.tool)?.effect === "read")) return null;
    return "change requires user_commanded_change, or need_specific_record for a read before the change.";
  }
  if (step.intent === "display") return "display is only for ui_show.";
  return "Unknown tool intent.";
}
