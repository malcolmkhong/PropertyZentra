/**
 * AI tool gate — THE single backend enforcement point for AI actions.
 * Order of checks (fail-closed):
 *   1. Tool exists and the assistant's actor role may invoke it at all
 *   2. The tool is switched on for the assistant (profile tools ∩ role reach); a call to any other
 *      tool is refused even when the model names it, and the refusal is audited
 *   3. Permission matrix decision for the tool's catalog ID (DESIGN F4):
 *
 *      | effect | matrix   | confirmChanges "always" (agent/member) | "when_required" (admin)       |
 *      |--------|----------|----------------------------------------|-------------------------------|
 *      | read   | ALLOWED  | execute                                | execute                       |
 *      | write  | ALLOWED  | PROPOSED (card: Confirm)               | execute                       |
 *      | any    | APPROVAL | PROPOSED (card: Submit for approval)   | PENDING (card: Approve / Deny) |
 *      | any    | FORBIDDEN / human-only | refuse                   | refuse                        |
 *
 *      PROPOSED and PENDING become an AI_ACTION approval through the action lifecycle
 *      (proposeAction: the request is checked first — record exists, ownership, valid values —
 *      and an invalid request never becomes a card; the reason goes back to the model).
 *   4. Executor runs with the caller's identity; ownership scoping happens inside the executors.
 * Every invocation is audit-logged (executed / refused) — approval rows carry their own audit
 * trail. Refusals are plain language: they name the action by its title and say where a person
 * does it, never an internal tool name.
 */
import { db } from "@/lib/core/db";
import { isLicenseVerificationActive } from "@/lib/auth/permissions";
import { executeTool, maskSecrets, type ActorRole, type ToolArgs, type ToolContext, type ToolResult } from "@/lib/ai/tools/executors";
import { toolByName, type ToolDef } from "@/lib/ai/tools/catalog";
import { catalogItem, decide } from "@/lib/ai/permissions";
import { guessHumanOnlyAction, humanPathFor } from "@/lib/ai/permission-catalog";
import { SETTINGS_SECTIONS, pageLabel } from "@/lib/ai/page-links";
import { proposeAction } from "@/lib/ai/assistants/actions";
import type { ActionProposal, AssistantKey, ConfirmChanges } from "@/lib/ai/assistants/types";
import { errorMessage } from "@/lib/core/api-client";

export type GateDecision =
  | { outcome: "EXECUTED"; result: ToolResult }
  /** a change prepared for the user's review (confirmation card); nothing happened yet */
  | { outcome: "PROPOSED"; proposal: ActionProposal; message: string }
  /** waiting for an administrator (Approval Center, or Approve / Deny on the admin's own card) */
  | { outcome: "PENDING_APPROVAL"; approvalId: string; proposal: ActionProposal; message: string }
  | { outcome: "FORBIDDEN"; reason: string }
  | { outcome: "ERROR"; reason: string };

export type GateInput = {
  toolName: string;
  args: ToolArgs;
  /** userId / userName and the assistant's actor role */
  ctx: ToolContext;
  /** chat linkage so cards and approved results land back in the conversation */
  sessionId?: string;
  assistant: AssistantKey;
  /** the assistant's enabled tools (profile tools ∩ role reach) */
  allowedTools: readonly string[];
  confirmChanges: ConfirmChanges;
  /**
   * A write the matrix allows is still prepared as a card (Confirm) whatever `confirmChanges` says —
   * a block's form or row action only prepares a change. A write that needs approval follows
   * `confirmChanges` as usual ("when_required": straight to Approve / Deny).
   */
  reviewAllowedWrites?: boolean;
  /**
   * Called once, right before the tool runs (the ALLOWED path only — never for a card, an approval
   * request or a refusal): the chat shows the result's loading skeleton only then. A throwing hook
   * never affects the run.
   */
  onExecute?: () => void;
};

function audit(level: "AUDIT" | "ERROR", action: string, message: string, meta?: Record<string, unknown>): Promise<void> {
  return db.systemLog.create({ data: { level, source: "ai_gate", action, message, ...(meta ? { meta: JSON.stringify(meta) } : {}) } }).then(() => {}, () => {});
}

/** Refusal for an action the assistant has no tool for. */
function unknownActionReason(requested: string, role: ActorRole): string {
  const humanOnly = guessHumanOnlyAction(requested);
  if (humanOnly) return `"${humanOnly.label}" is done by a person, not by the assistant — ${humanPathFor(humanOnly, role)}.`;
  return "The assistant has no action for that. It may be something only a person can do in the admin screens.";
}

/** Refusal for a tool that is switched off on this assistant. */
function switchedOffReason(tool: ToolDef, role: ActorRole): string {
  return role === "ADMIN"
    ? `"${tool.title}" is switched off for this assistant. An administrator can switch it on in ${pageLabel("/admin/assistants")}.`
    : `This assistant cannot "${tool.title}" here.`;
}

/** Refusal for an action the permission matrix (or the human-only policy) does not allow. */
function forbiddenReason(tool: ToolDef, role: ActorRole): string {
  const item = catalogItem(tool.catalogId);
  if (item?.danger) return `"${tool.title}" is done by a person, not by the assistant — ${humanPathFor(item, role)}.`;
  return role === "ADMIN"
    ? `The assistant is not allowed to "${tool.title}". An administrator can change that in ${SETTINGS_SECTIONS.aiPermissions}, or do it in the admin screens.`
    : `The platform does not allow the assistant to "${tool.title}" for you.`;
}

/** What the model is told about a card (the user sees the card itself). */
function proposalMessage(proposal: ActionProposal, duplicate: boolean): string {
  const target = proposal.preview.target?.label ? ` — ${proposal.preview.target.label}` : "";
  const subject = `"${proposal.title}"${target}`;
  if (proposal.state === "PENDING") {
    return duplicate
      ? `${subject} is already waiting for an administrator's approval (card shown with Approve / Deny). Nothing has changed yet.`
      : `${subject} needs an administrator's approval. It is shown as a card with Approve / Deny; nothing has changed yet.`;
  }
  const next = proposal.needsApproval ? "the user submits it and an administrator approves it" : "the user confirms it";
  return `${duplicate ? "The same change is already shown" : "Prepared and shown"} to the user as a review card: ${subject}. NOTHING has changed yet — it happens only after ${next}.`;
}

/** Turn a write into a confirmation card (PROPOSED) or an approval request (PENDING). */
async function propose(tool: ToolDef, input: GateInput, needsApproval: boolean, label: string): Promise<GateDecision> {
  const result = await proposeAction({
    toolName: input.toolName,
    args: input.args ?? {},
    ctx: input.ctx,
    chatSessionId: input.sessionId ?? null,
    assistant: input.assistant,
    needsApproval,
    initialState: needsApproval && input.confirmChanges !== "always" ? "PENDING" : "PROPOSED",
  });
  if (!result.ok) return { outcome: "ERROR", reason: `Not prepared — ${result.reason}` };
  const { proposal, duplicate } = result;
  if (duplicate) await audit("AUDIT", "proposal_repeated", `Repeated ${input.toolName} (${label}) for ${input.ctx.role} ${input.ctx.userName}: the open card is reused`, { approvalId: proposal.approvalId });
  const message = proposalMessage(proposal, duplicate);
  return proposal.state === "PENDING"
    ? { outcome: "PENDING_APPROVAL", approvalId: proposal.approvalId, proposal, message }
    : { outcome: "PROPOSED", proposal, message };
}

export async function runToolViaGate(input: GateInput): Promise<GateDecision> {
  const { ctx } = input;
  const tool = toolByName(input.toolName);
  if (!tool) {
    return { outcome: "FORBIDDEN", reason: unknownActionReason(input.toolName, ctx.role) };
  }
  if (!tool.roles.includes(ctx.role)) {
    await audit("AUDIT", "forbidden_role", `Refused ${input.toolName} for ${ctx.role} ${ctx.userName} (${input.assistant} assistant): beyond the role's reach`);
    return { outcome: "FORBIDDEN", reason: `"${tool.title}" is not available to your account.` };
  }
  if (!input.allowedTools.includes(tool.name)) {
    await audit("AUDIT", "forbidden_assistant", `Refused ${input.toolName} for ${ctx.role} ${ctx.userName}: switched off on the ${input.assistant} assistant`);
    return { outcome: "FORBIDDEN", reason: switchedOffReason(tool, ctx.role) };
  }

  if (ctx.role === "AGENT") {
    const agent = await db.user.findUnique({
      where: { id: ctx.userId },
      select: { licenseVerificationStatus: true, licenseVerificationExpiresAt: true },
    });
    if (!agent || !isLicenseVerificationActive(agent)) {
      await audit("AUDIT", "forbidden_license_unverified", `Refused ${input.toolName} for AGENT ${ctx.userName}: LPEPH verification required`);
      return { outcome: "FORBIDDEN", reason: "LPEPH verification required — verify your registration in Agent Profile before using the agent assistant." };
    }
  }

  const item = catalogItem(tool.catalogId);
  // Human-only (danger) actions are refused whatever the stored matrix says
  const decision = item?.danger ? "FORBIDDEN" : await decide(tool.catalogId);
  const label = item ? `${item.id} ${item.label}` : tool.title;

  if (decision === "FORBIDDEN") {
    await audit("AUDIT", "forbidden", `Refused ${input.toolName} (${label}) for ${ctx.role} ${ctx.userName}: FORBIDDEN by matrix`);
    return { outcome: "FORBIDDEN", reason: forbiddenReason(tool, ctx.role) };
  }
  const reviewFirst = tool.effect === "write" && (input.confirmChanges === "always" || input.reviewAllowedWrites === true);
  if (decision === "APPROVAL" || reviewFirst) return propose(tool, input, decision === "APPROVAL", label);

  // ALLOWED (reads; writes of an assistant that asks only when the matrix requires approval)
  try {
    input.onExecute?.();
  } catch {
    // a display hook never stops or changes the run
  }
  try {
    const result = await executeTool(input.toolName, input.args ?? {}, { ...ctx, sessionId: input.sessionId });
    await audit("AUDIT", "executed", `Executed ${input.toolName} (${label}) for ${ctx.role} ${ctx.userName}`, { summary: maskSecrets(result.summary, result.secrets ?? []).slice(0, 300), assistant: input.assistant });
    return { outcome: "EXECUTED", result };
  } catch (e) {
    const reason = errorMessage(e, "Execution failed");
    await audit("ERROR", "failed", `Tool ${input.toolName} failed for ${ctx.userName}: ${reason}`);
    return { outcome: "ERROR", reason };
  }
}
