/**
 * [INPUT]: depends on the policy kernel (fresh resolution + stored authorization), previewAction, authorized executor dispatch and chat/notification services
 * [OUTPUT]: exports executeAiAction(), rejectAiAction(), loadActionPayload(), protectActionArgs(), revealActionArgs(), scrubSecretArgs(), actionTitle and stored payload types
 * [POS]: final execution boundary for claimed AI_ACTION approvals; revalidates current account, assistant, role, LPEPH, matrix and args hash, re-runs preview, then executes and reports the outcome
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * AI action runner — executes (or drops) a stored AI_ACTION approval and pushes the outcome back
 * into the requester's chat session (+ a notification when someone else decided). Called by the
 * action lifecycle (src/lib/ai/assistants/actions.ts: the owner's Confirm) and by resolveApproval
 * (an admin's Approve / Deny, in chat or in the Approval Center) after the row was claimed, so it
 * runs at most once. A failed execution is reported as such (the row then becomes FAILED), never
 * as "done".
 */
import { db } from "@/lib/core/db";
import { executeAuthorizedTool, maskSecrets, secretArgValues, type ToolArgs, type ActorRole } from "@/lib/ai/tools/executors";
import { toolByName } from "@/lib/ai/tools/catalog";
import { catalogItem } from "@/lib/ai/permission-catalog";
import { changeLine, previewAction, type ActionPreview } from "@/lib/ai/tools/preview";
import { actionAssistant, authorizeStoredTool, resolvePolicy } from "@/lib/ai/policy";
import type { AssistantKey } from "@/lib/ai/assistants/types";
import { notifyUser } from "@/lib/notifications/notify";
import { postToChat } from "@/lib/ai/chat-posts";
import { pageLabelFor } from "@/lib/ai/page-links";
import { withoutIds } from "@/lib/ai/chat-protocol";
import { errorMessage } from "@/lib/core/api-client";
import { parseObj, readableResultText } from "@/lib/core/format";
import { encryptProviderSecret, decryptProviderSecret, isEncryptedProviderSecret } from "@/lib/ai/providers/secret-box";

/** Approval.payload of an AI_ACTION row. */
export type StoredActionPayload = {
  tool: string; // executor name
  catalogId: string; // permission catalog ID (e.g. "A3")
  args: ToolArgs;
  /** the chat that proposed it (also Approval.chatSessionId) */
  sessionId: string | null;
  userId: string;
  /** the actor role the tool runs as (the assistant's role) */
  role: ActorRole;
  userName: string;
  preview?: ActionPreview;
  /** rows created by the assistants (W7); older rows have none */
  assistant?: AssistantKey;
  /** the permission matrix said APPROVAL when it was proposed */
  needsApproval?: boolean;
  sensitive?: boolean;
  /** SHA-256 of tool + canonical plaintext args; catches stored-request tampering */
  argsHash?: string;
  /** policy semantics version at proposal time */
  policyVersion?: string;
};

/** Who decided: the owner confirming their own card, or an admin approving / denying. */
export type ActionDecider = { name: string; userId?: string; via: "confirm" | "approve" };

export type AiActionOutcome =
  | { ok: true; summary: string; outcome: string }
  | { ok: false; summary: string; outcome: string; error: string };

/** Where the requester reads the outcome: their own notifications page. */
const NOTIFICATION_HOME: Record<ActorRole, string> = { ADMIN: "/admin/approvals", AGENT: "/agent/notifications", USER: "/account/notifications" };

export function loadActionPayload(approval: { payload: string | null }): StoredActionPayload | null {
  const parsed = parseObj<Partial<StoredActionPayload> | null>(approval.payload, null);
  return parsed && typeof parsed.tool === "string" ? (parsed as StoredActionPayload) : null;
}

/** Encrypt secret arguments before persistence so the approval row never holds raw credentials. */
export function protectActionArgs(toolName: string, args: ToolArgs): ToolArgs {
  const secretKeys = toolByName(toolName)?.secretArgs ?? [];
  if (secretKeys.length === 0) return args;
  const next: ToolArgs = { ...args };
  for (const key of secretKeys) {
    const value = next[key];
    if (typeof value === "string" && value.trim() && !isEncryptedProviderSecret(value)) {
      next[key] = encryptProviderSecret(value);
    }
  }
  return next;
}

/** Decrypt stored secret arguments right before execution. */
export function revealActionArgs(toolName: string, args: ToolArgs): ToolArgs {
  const secretKeys = toolByName(toolName)?.secretArgs ?? [];
  if (secretKeys.length === 0) return args;
  const next: ToolArgs = { ...args };
  for (const key of secretKeys) {
    const value = next[key];
    if (typeof value === "string" && isEncryptedProviderSecret(value)) {
      next[key] = decryptProviderSecret(value);
    }
  }
  return next;
}

/** The action's plain-language name ("Update listing"), never the internal tool key. */
export const actionTitle = (tool: string | undefined, fallback: string) => (tool ? toolByName(tool)?.title : undefined) ?? fallback;

/** Secret arguments (an AI provider key) are needed until the action ends, then scrubbed from the stored request. */
export async function scrubSecretArgs(approvalId: string, payload: StoredActionPayload): Promise<void> {
  const argSecrets = secretArgValues(payload.args ?? {}, toolByName(payload.tool)?.secretArgs);
  if (argSecrets.length === 0) return;
  await db.approval.update({ where: { id: approvalId }, data: { payload: JSON.stringify(maskSecrets(payload, argSecrets)) } }).catch(() => {});
}

/**
 * What a carried-out card did, in the user's words (Q10/N13): the card's target and its
 * "before → after" rows (human field labels and values) when it changed existing values, else the
 * tool's result text without ids (a new record, a run, a key shown once). The tool's own summary
 * (with ids) stays on the step record for the model.
 */
function resultText(summary: string, preview: ActionPreview | undefined, hasSecrets: boolean): string {
  const changes = preview?.changes.some((c) => c.before !== null) ? changeLine(preview) : "";
  // status codes as words ("Status ACTIVE" → "Status Active"); a text with a secret stays exact, so masking finds the secret
  if (!changes) return hasSecrets ? withoutIds(summary) : readableResultText(withoutIds(summary));
  return `${preview?.target?.label ? `${preview.target.label} — ` : ""}${changes}.`;
}

/** Execute a claimed AI action and tell the requester what really happened. */
export async function executeAiAction(approvalId: string, decider: ActionDecider): Promise<AiActionOutcome> {
  const approval = await db.approval.findUnique({ where: { id: approvalId } });
  if (!approval) throw new Error("Approval not found");
  const payload = loadActionPayload(approval);
  if (!payload) {
    const error = "its stored request is missing or unreadable";
    return { ok: false, summary: `The AI action could not be run — ${error}.`, outcome: `Couldn't apply: ${error}. Nothing was changed.`, error };
  }
  const title = actionTitle(payload.tool, approval.title);
  let role: ActorRole = payload.role ?? "ADMIN";
  const argSecrets = secretArgValues(payload.args ?? {}, toolByName(payload.tool)?.secretArgs);
  const input = maskSecrets(payload.args, argSecrets);
  const approvedBy = decider.via === "approve" ? `Approved by ${decider.name}` : "Confirmed";

  let outcome: AiActionOutcome;
  let resultSecrets: string[] = [];
  let toolEntry: Record<string, unknown>;
  let link: string | undefined;
  try {
    // Stored approvals carry intent, never standing authority: reload current DB policy, assistant,
    // role, LPEPH, profile tool, matrix and canonical argument binding before execution.
    const resolution = await resolvePolicy(payload.userId, actionAssistant(payload));
    if (!resolution.ok) {
      await db.systemLog.create({ data: { level: "AUDIT", source: "ai_gate", action: "action_revalidation_failed", message: `Refused stored action for ${payload.userId}: ${resolution.message}`, meta: JSON.stringify({ approvalId, assistant: actionAssistant(payload), code: resolution.code }) } }).catch(() => {});
      throw new Error(resolution.message);
    }
    const policy = resolution.policy;
    role = policy.actorRole;
    const execArgs = revealActionArgs(payload.tool, payload.args ?? {});
    const authorization = authorizeStoredTool(policy, payload, execArgs);
    if (!authorization.ok) {
      await db.systemLog.create({ data: { level: "AUDIT", source: "ai_gate", action: "action_revalidation_failed", message: `Refused stored action ${payload.tool} for ${policy.actorRole} ${policy.user.id}: ${authorization.reason}`, meta: JSON.stringify({ approvalId, assistant: policy.assistant, code: authorization.code, policyVersion: policy.policyVersion }) } }).catch(() => {});
      throw new Error(authorization.reason);
    }
    const ctx = { userId: policy.user.id, userName: policy.user.name || policy.user.email, role: policy.actorRole, sessionId: payload.sessionId || undefined };
    // Re-run the tool's own dry-run checks against current data before the write.
    const preview = await previewAction(payload.tool, execArgs, ctx);
    if (!preview.ok) throw new Error(preview.errors.join(" ") || "The request is no longer valid.");
    const result = await executeAuthorizedTool(authorization, execArgs, ctx);
    resultSecrets = result.secrets ?? [];
    link = result.link;
    const done = maskSecrets(resultText(result.summary, payload.preview, resultSecrets.length > 0), resultSecrets);
    outcome = { ok: true, summary: `${approvedBy} and done — ${title}: ${done}`, outcome: done };
    toolEntry = { tool: payload.tool, title, input, summary: maskSecrets(result.summary, resultSecrets), output: result.data ?? result.summary, table: result.table, images: result.images, link: result.link, linkLabel: pageLabelFor(result.link) ?? undefined, pending: false, approved: true, approvalId, ...(result.running ? { running: true } : {}) };
  } catch (e) {
    const error = withoutIds(errorMessage(e, "Execution failed"));
    const who = decider.via === "approve" ? `An administrator (${decider.name}) approved "${title}"` : `You confirmed "${title}"`;
    outcome = { ok: false, summary: `${who}, but it could not be completed: ${error} It was not carried out.`, outcome: error, error };
    toolEntry = { tool: payload.tool, title, input, error, pending: false, approved: true, failed: true, approvalId };
  }
  await scrubSecretArgs(approvalId, payload);

  // a new secret (e.g. API key) is shown once: the session reader / card status masks it after the first read;
  // the result is shown through the registry like a step of a turn (file-download, table, run progress …)
  await postToChat(
    payload.sessionId,
    outcome.summary,
    {
      tools: [toolEntry],
      actionResult: { approvalId, state: outcome.ok ? "APPROVED" : "FAILED" },
      ...(resultSecrets.length > 0 ? { revealOnce: resultSecrets } : {}),
    },
    { role, secrets: [...argSecrets, ...resultSecrets] },
  );
  if (decider.via === "approve" && decider.userId !== payload.userId) {
    await notifyUser(
      payload.userId,
      outcome.ok ? `Done: ${title}` : `Approved but failed: ${title}`,
      maskSecrets(outcome.summary, resultSecrets).slice(0, 500),
      link ?? NOTIFICATION_HOME[role],
      "SYSTEM",
    );
  }

  const item = catalogItem(payload.catalogId);
  const summary = `${item ? `[${item.id}] ${item.label}` : title}: ${maskSecrets(outcome.summary, resultSecrets)}`;
  return { ...outcome, summary };
}

/** Record a denial in the requester's chat (+ notification when someone else denied). */
export async function rejectAiAction(approvalId: string, decider: { name: string; userId?: string }, note?: string): Promise<string> {
  const approval = await db.approval.findUnique({ where: { id: approvalId } });
  if (!approval) return "AI action request rejected.";
  const payload = loadActionPayload(approval);
  const title = actionTitle(payload?.tool, approval.title);
  const because = note?.trim() ? ` Note: ${note.trim()}` : "";
  if (payload) {
    await scrubSecretArgs(approvalId, payload);
    await postToChat(payload.sessionId, `Your request "${title}" was denied by ${decider.name}.${because} Nothing was changed.`, {
      tools: [{ tool: payload.tool, title, pending: false, rejected: true, approvalId }],
      actionResult: { approvalId, state: "REJECTED" },
    });
    if (decider.userId !== payload.userId) {
      await notifyUser(payload.userId, `Request denied: ${title}`, `"${title}" was not carried out — an administrator denied the request.${because}`.slice(0, 500), NOTIFICATION_HOME[payload.role ?? "ADMIN"], "SYSTEM");
    }
  }
  return `AI action "${title}" denied — nothing was changed.`;
}
