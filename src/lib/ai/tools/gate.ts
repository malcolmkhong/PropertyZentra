/**
 * AI tool gate — THE single backend enforcement point for AI actions.
 * Order of checks (fail-closed):
 *   1. Tool exists and role is allowed to invoke it at all
 *   2. Permission matrix decision for the tool's catalog ID:
 *      - ALLOWED  -> execute immediately
 *      - APPROVAL -> store the request as an AI_ACTION approval and notify admins
 *      - FORBIDDEN-> refuse
 *   3. Executor runs with the caller's identity; ownership scoping happens
 *      inside the executors.
 * Every invocation is audit-logged (ALLOWED/REFUSED) — approval rows carry
 * their own audit trail.
 */
import { db } from "@/lib/db";
import { executeTool, type ToolArgs, type ToolContext, type ToolResult } from "@/lib/ai/tools/executors";
import { toolByName } from "@/lib/ai/tools/catalog";
import { catalogItem, decide } from "@/lib/ai/permissions";
import { notifyAdmins, notifyUser } from "@/lib/notify";
import { labelize } from "@/lib/format";

export type GateDecision =
  | { outcome: "EXECUTED"; result: ToolResult }
  | { outcome: "PENDING_APPROVAL"; approvalId: string; message: string }
  | { outcome: "FORBIDDEN"; reason: string }
  | { outcome: "ERROR"; reason: string };

export type GateInput = {
  toolName: string;
  args: ToolArgs;
  ctx: ToolContext;
  /** chat linkage so approved results land back in the conversation */
  sessionId?: string;
};

export async function runToolViaGate(input: GateInput): Promise<GateDecision> {
  const tool = toolByName(input.toolName);
  if (!tool) {
    return { outcome: "FORBIDDEN", reason: `Unknown action "${input.toolName}" — it may be a human-only operation.` };
  }
  if (!tool.roles.includes(input.ctx.role)) {
    return { outcome: "FORBIDDEN", reason: `Your account role (${input.ctx.role}) is not permitted to use "${tool.title}".` };
  }

  const decision = await decide(tool.catalogId);
  const item = catalogItem(tool.catalogId);
  const label = item ? `${item.id} ${item.label}` : tool.title;

  if (decision === "FORBIDDEN") {
    await db.systemLog.create({
      data: { level: "AUDIT", source: "ai_gate", action: "forbidden", message: `Refused ${input.toolName} (${label}) for ${input.ctx.role} ${input.ctx.userName}: FORBIDDEN by matrix` },
    }).catch(() => {});
    return { outcome: "FORBIDDEN", reason: `"${tool.title}" is classified as Not Allowed in the AI permission matrix, so I cannot perform it.` };
  }

  if (decision === "APPROVAL") {
    // Deduplicate: the same tool+args pending for the same user returns the existing request
    const argsJson = JSON.stringify(input.args ?? {});
    const existing = await db.approval.findFirst({
      where: { status: "PENDING", type: "AI_ACTION", submittedBy: input.ctx.userId, payload: { contains: `"tool":"${input.toolName}"` } },
    });
    if (existing && existing.payload?.includes(argsJson.slice(1, 200))) {
      return { outcome: "PENDING_APPROVAL", approvalId: existing.id, message: `An identical request for "${tool.title}" is already awaiting approval.` };
    }
    const approval = await db.approval.create({
      data: {
        type: "AI_ACTION",
        refId: input.toolName,
        title: `${tool.title} — requested by ${input.ctx.userName}`,
        summary: `AI assistant requests permission to run "${tool.title}" (${label}). Nothing is executed until an admin approves.`,
        payload: JSON.stringify({ tool: input.toolName, catalogId: tool.catalogId, args: input.args ?? {}, sessionId: input.sessionId ?? null, userId: input.ctx.userId, role: input.ctx.role, userName: input.ctx.userName }),
        submittedBy: input.ctx.userId,
        source: "AI_AGENT",
        status: "PENDING",
      },
    });
    await notifyAdmins(
      "AI action needs approval",
      `${input.ctx.userName} (${input.ctx.role}) requests "${tool.title}". Open the Approval Center to allow or refuse it.`,
      "/admin/approvals",
    );
    await notifyUser(input.ctx.userId, "AI request submitted", `Waiting for approval: "${tool.title}". You will see the result here once decided.`, "/account");
    await db.systemLog.create({
      data: { level: "AUDIT", source: "ai_gate", action: "pending_approval", message: `Queued ${input.toolName} (${label}) for approval — ${input.ctx.role} ${input.ctx.userName}`, meta: JSON.stringify({ approvalId: approval.id }) },
    }).catch(() => {});
    return {
      outcome: "PENDING_APPROVAL",
      approvalId: approval.id,
      message: `"${tool.title}" requires human approval, so I have submitted it to the Approval Center. You will get the result here as soon as an administrator decides.`,
    };
  }

  // ALLOWED
  try {
    const result = await executeTool(input.toolName, input.args ?? {}, input.ctx);
    await db.systemLog.create({
      data: { level: "AUDIT", source: "ai_gate", action: "executed", message: `Executed ${input.toolName} (${label}) for ${input.ctx.role} ${input.ctx.userName}`, meta: JSON.stringify({ summary: result.summary.slice(0, 300) }) },
    }).catch(() => {});
    return { outcome: "EXECUTED", result };
  } catch (e) {
    const reason = e instanceof Error ? e.message : "Execution failed";
    await db.systemLog.create({
      data: { level: "ERROR", source: "ai_gate", action: "failed", message: `Tool ${input.toolName} failed for ${input.ctx.userName}: ${reason}` },
    }).catch(() => {});
    return { outcome: "ERROR", reason };
  }
}

/** Human-readable suffix used in chat replies when a tool errors or is refused. */
export function gateFailureText(decision: GateDecision): string | null {
  if (decision.outcome === "FORBIDDEN") return decision.reason;
  if (decision.outcome === "ERROR") return `The action could not be completed: ${decision.reason}`;
  if (decision.outcome === "PENDING_APPROVAL") return decision.message;
  return null;
}

export const gateLabels = { labelize };
