/**
 * [INPUT]: depends on the policy kernel, authorized executor dispatch, stored action proposals and audit logging
 * [OUTPUT]: exports runToolViaGate(), GateInput and GateDecision
 * [POS]: interactive tool authorization boundary for chat turns and block events; resolves a fresh database policy snapshot on every call, applies confirmation rules, audits refusals and executes only authorized tools
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * AI tool gate — the interactive entry to the single backend authorization path.
 *
 * The gate resolves one fresh policy snapshot (`policy/index.ts`): account status, assistant
 * access/enabled profile, actor role, enabled tools, LPEPH, permission matrix and quota key.
 * The policy kernel decides tool reach, profile on/off, LPEPH, human-only actions and matrix;
 * this module only applies the interaction rule (execute now vs confirmation card vs approval
 * request), audits the decision and never executes a tool without an authorization.
 *
 * | effect | matrix   | confirmChanges "always" (agent/member) | "when_required" (admin)       |
 * |--------|----------|----------------------------------------|-------------------------------|
 * | read   | ALLOWED  | execute                                | execute                       |
 * | write  | ALLOWED  | PROPOSED (card: Confirm)               | execute                       |
 * | any    | APPROVAL | PROPOSED (card: Submit for approval)   | PENDING (card: Approve / Deny) |
 * | any    | FORBIDDEN / human-only | refuse                   | refuse                        |
 */
import { db } from "@/lib/core/db";
import { executeAuthorizedTool, maskSecrets, type ToolContext, type ToolResult } from "@/lib/ai/tools/executors";
import { proposeAction } from "@/lib/ai/assistants/actions";
import type { ActionProposal, AssistantKey, ConfirmChanges } from "@/lib/ai/assistants/types";
import { errorMessage } from "@/lib/core/api-client";
import {
  authorizeToolForPolicy,
  resolvePolicy,
  type ActorPolicy,
  type ToolAuthorization,
} from "@/lib/ai/policy";
import type { ToolArgs } from "@/lib/ai/tools/executors/types";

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
  /** account identity carried from the request; policy re-reads the authoritative row from DB */
  ctx: ToolContext;
  /** chat linkage so cards and approved results land back in the conversation */
  sessionId?: string;
  assistant: AssistantKey;
  /** retained for callers/tests; the fresh policy snapshot resolved for this call is authoritative */
  allowedTools?: readonly string[];
  confirmChanges?: ConfirmChanges;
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

function effectiveContext(policy: ActorPolicy, sessionId: string | undefined): ToolContext {
  return {
    userId: policy.user.id,
    userName: policy.user.name || policy.user.email,
    role: policy.actorRole,
    ...(sessionId ? { sessionId } : {}),
  };
}

/** Turn a write into a confirmation card (PROPOSED) or an approval request (PENDING). */
async function propose(
  authorization: Extract<ToolAuthorization, { ok: true }>,
  input: GateInput,
  policy: ActorPolicy,
  ctx: ToolContext,
  needsApproval: boolean,
  label: string,
): Promise<GateDecision> {
  const result = await proposeAction({
    toolName: input.toolName,
    args: input.args ?? {},
    ctx,
    chatSessionId: input.sessionId ?? null,
    assistant: input.assistant,
    needsApproval,
    initialState: needsApproval && policy.profile.confirmChanges !== "always" ? "PENDING" : "PROPOSED",
    policyVersion: policy.policyVersion,
  });
  if (!result.ok) return { outcome: "ERROR", reason: `Not prepared — ${result.reason}` };
  const { proposal, duplicate } = result;
  if (duplicate) {
    await audit("AUDIT", "proposal_repeated", `Repeated ${input.toolName} (${label}) for ${ctx.role} ${ctx.userName}: the open card is reused`, {
      approvalId: proposal.approvalId,
      assistant: input.assistant,
      policyVersion: policy.policyVersion,
      ...(authorization.item ? { catalogId: authorization.item.id } : {}),
    });
  }
  const message = proposalMessage(proposal, duplicate);
  return proposal.state === "PENDING"
    ? { outcome: "PENDING_APPROVAL", approvalId: proposal.approvalId, proposal, message }
    : { outcome: "PROPOSED", proposal, message };
}

export async function runToolViaGate(input: GateInput): Promise<GateDecision> {
  // Every live tool call re-reads fresh authority from the database: a long turn or a mid-turn
  // suspension / matrix change must not keep an older snapshot alive.
  const resolved = await resolvePolicy(input.ctx.userId, input.assistant);
  if (!resolved.ok) {
    await audit("AUDIT", "forbidden_policy", `Refused ${input.toolName}: ${resolved.message}`, {
      assistant: input.assistant,
      userId: input.ctx.userId,
      code: resolved.code,
    });
    return { outcome: "FORBIDDEN", reason: resolved.message };
  }
  const { policy } = resolved;
  const authorization = authorizeToolForPolicy(policy, input.toolName);
  if (!authorization.ok) {
    const action =
      authorization.code === "ROLE_NOT_ALLOWED"
        ? "forbidden_role"
        : authorization.code === "TOOL_DISABLED"
          ? "forbidden_assistant"
          : authorization.code === "LICENSE_REQUIRED"
            ? "forbidden_license_unverified"
            : authorization.code === "UNKNOWN_TOOL"
              ? "forbidden_unknown"
              : "forbidden";
    await audit("AUDIT", action, `Refused ${input.toolName} for ${policy.actorRole} ${policy.user.name || policy.user.email} (${input.assistant} assistant): ${authorization.code}`, {
      assistant: input.assistant,
      userId: policy.user.id,
      policyVersion: policy.policyVersion,
      ...(authorization.label ? { label: authorization.label } : {}),
    });
    return { outcome: "FORBIDDEN", reason: authorization.reason };
  }

  const { tool, decision, label } = authorization;
  const ctx = effectiveContext(policy, input.sessionId);
  const reviewFirst = tool.effect === "write" && (policy.profile.confirmChanges === "always" || input.reviewAllowedWrites === true);
  if (decision === "APPROVAL" || reviewFirst) {
    return propose(authorization, input, policy, ctx, decision === "APPROVAL", label);
  }

  // ALLOWED (reads; writes of an assistant that asks only when the matrix requires approval)
  try {
    input.onExecute?.();
  } catch {
    // a display hook never stops or changes the run
  }
  try {
    const result = await executeAuthorizedTool(authorization, input.args ?? {}, ctx);
    await audit("AUDIT", "executed", `Executed ${input.toolName} (${label}) for ${ctx.role} ${ctx.userName}`, {
      summary: maskSecrets(result.summary, result.secrets ?? []).slice(0, 300),
      assistant: input.assistant,
      policyVersion: policy.policyVersion,
    });
    return { outcome: "EXECUTED", result };
  } catch (e) {
    const reason = errorMessage(e, "Execution failed");
    await audit("ERROR", "failed", `Tool ${input.toolName} failed for ${ctx.userName}: ${reason}`, {
      assistant: input.assistant,
      policyVersion: policy.policyVersion,
    });
    return { outcome: "ERROR", reason };
  }
}
