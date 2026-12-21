/**
 * [INPUT]: depends on the policy kernel, action preflight, secret protection, approval storage and chat notifications
 * [OUTPUT]: exports proposeAction(), applyActionDecision(), action status helpers and action audit helpers
 * [POS]: confirmation-card lifecycle for AI_ACTION approvals; proposals bind argsHash/policyVersion and every confirm/submit path re-resolves fresh policy before execution
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Action lifecycle behind the confirmation card (DESIGN F4 / D3) — server only.
 *
 * Every write the assistants prepare becomes an AI_ACTION Approval row:
 *
 *   PROPOSED --confirm/submit (owner, matrix ALLOWED)---> execute → APPROVED | FAILED
 *   PROPOSED --confirm/submit (owner, matrix APPROVAL)--> PENDING (admins notified; Approval Center)
 *   PROPOSED --approve (owner who is an ADMIN)----------> execute → APPROVED | FAILED
 *   PROPOSED --cancel/withdraw (owner) / 24 h-----------> CANCELLED / EXPIRED
 *   PENDING  --cancel/withdraw (owner)------------------> CANCELLED
 *   PENDING  --approve (any admin: card or Center)------> execute → APPROVED | FAILED (resolveApproval)
 *   PENDING  --deny (any admin, note)-------------------> REJECTED
 *
 * Race-safe and idempotent: every move is a conditional update on the current status (and, for
 * executions, a claim via resolvedAt), so a double click, a second tab or a second admin can never
 * act twice; repeating a decision that already happened returns the current state (`changed: false`).
 * Expiry is lazy: stale PROPOSED rows become EXPIRED whenever they are read or acted on.
 */
import { db } from "@/lib/core/db";
import type { Approval, Prisma } from "@prisma/client";
import { auditLog } from "@/lib/core/audit";
import { notifyAdmins, notifyUser } from "@/lib/notifications/notify";
import { actionArgsHash, actionAssistant, authorizeToolForPolicy, resolvePolicy } from "@/lib/ai/policy";
import { toolByName } from "@/lib/ai/tools/catalog";
import { maskSecrets, secretArgValues, type ToolArgs, type ToolContext } from "@/lib/ai/tools/executors";
import { changeLine, previewAction, toPreviewView } from "@/lib/ai/tools/preview";
import { actionTitle, executeAiAction, loadActionPayload, protectActionArgs, scrubSecretArgs, type AiActionOutcome, type StoredActionPayload } from "@/lib/ai/action-runner";
import { resolveApproval } from "@/lib/approvals/approvals";
import { ServiceError } from "@/lib/services/service-utils";
import { errorMessage } from "@/lib/core/api-client";
import { parseObj } from "@/lib/core/format";
import {
  ACTION_STATES,
  type ActionDecision,
  type ActionProposal,
  type ActionState,
  type ActionStatus,
  type ActorRole,
  type AssistantKey,
  type AssistantUser,
} from "@/lib/ai/assistants/types";

/** A proposal not confirmed within this time expires (DESIGN F4: 24 h). */
export const PROPOSAL_TTL_MS = 24 * 60 * 60 * 1000;
/** Most cards one batch call ("Submit all") may decide. */
export const MAX_BATCH_DECISIONS = 20;
export const ACTION_DECISIONS: readonly ActionDecision[] = ["confirm", "submit", "cancel", "withdraw", "approve", "deny"];

/**
 * The transition table: who may take a decision, from which states, and the states it ends in
 * (a repeat while already in one of them is an idempotent no-op).
 */
export const ACTION_TRANSITIONS: Record<ActionDecision, { who: "owner" | "admin"; from: readonly ActionState[]; to: readonly ActionState[] }> = {
  confirm: { who: "owner", from: ["PROPOSED"], to: ["PENDING", "APPROVED", "FAILED"] },
  submit: { who: "owner", from: ["PROPOSED"], to: ["PENDING", "APPROVED", "FAILED"] },
  cancel: { who: "owner", from: ["PROPOSED", "PENDING"], to: ["CANCELLED"] },
  withdraw: { who: "owner", from: ["PROPOSED", "PENDING"], to: ["CANCELLED"] },
  approve: { who: "admin", from: ["PENDING"], to: ["APPROVED", "FAILED"] },
  deny: { who: "admin", from: ["PENDING"], to: ["REJECTED"] },
};

/** The signed-in account acting on a card (fresh from the database). */
export type ActionActor = AssistantUser & { userId: string; userName: string };

/** The actor from a fresh session user (requireActiveUser). */
export function actionActorOf(user: { id: string; name: string; role: string; status?: string | null; agentStatus?: string | null }): ActionActor {
  const role: ActorRole = user.role === "ADMIN" || user.role === "AGENT" ? user.role : "USER";
  return { userId: user.id, userName: user.name || user.role.toLowerCase(), role, status: user.status, agentStatus: user.agentStatus };
}

/** A card as the dock renders it: what was proposed + its live status. */
export type ActionCard = { proposal: ActionProposal; status: ActionStatus };

export type ActionDecisionResult =
  | { ok: true; changed: boolean; status: ActionStatus; message: string; /** another request is executing it right now */ applying?: boolean }
  | { ok: false; httpStatus: 400 | 403 | 404 | 409; error: string; status?: ActionStatus };

export type ProposeActionInput = {
  toolName: string;
  args: ToolArgs;
  /** userId / userName / role — role is the assistant's actor role (ASSISTANT_ACTOR_ROLE) */
  ctx: ToolContext;
  chatSessionId: string | null;
  assistant: AssistantKey;
  /** the permission matrix says APPROVAL for this tool */
  needsApproval: boolean;
  /** PROPOSED = card waiting for the owner; PENDING = straight to the admins (Console Assistant, confirmChanges "when_required") */
  initialState: "PROPOSED" | "PENDING";
  /** policy version the proposal was authorized under */
  policyVersion?: string;
};

export type ProposeActionResult =
  | { ok: true; proposal: ActionProposal; /** an identical open card already existed (returned instead) */ duplicate: boolean }
  | { ok: false; reason: string };

const isActionState = (value: string): value is ActionState => (ACTION_STATES as readonly string[]).includes(value);
const stateOf = (row: Pick<Approval, "status">): ActionState => (isActionState(row.status) ? row.status : "PENDING");
const OPEN_STATES: ActionState[] = ["PROPOSED", "PENDING"];

/** JSON with sorted keys, so { a, b } and { b, a } compare equal. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stableJson((value as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(value) ?? "null";
}

function audit(action: string, message: string, meta: Record<string, unknown>): Promise<void> {
  return auditLog({ source: "ai_chat", action, message, meta });
}

// ---------------------------------------------------------------- expiry

/** Lazy expiry: PROPOSED rows older than the TTL (and not being executed) become EXPIRED. */
export async function expireStaleProposals(scope: Prisma.ApprovalWhereInput = {}): Promise<number> {
  const stale = { ...scope, type: "AI_ACTION", status: "PROPOSED", resolvedAt: null, requestedAt: { lt: new Date(Date.now() - PROPOSAL_TTL_MS) } };
  const rows = await db.approval.findMany({ where: stale, select: { id: true, payload: true } });
  let expired = 0;
  for (const row of rows) {
    const { count } = await db.approval.updateMany({
      where: { id: row.id, status: "PROPOSED", resolvedAt: null },
      data: { status: "EXPIRED", resolvedAt: new Date(), resolvedBy: "system", outcome: "Expired — it was not confirmed within 24 hours. Nothing was changed." },
    });
    expired += count;
    const payload = loadActionPayload(row);
    if (count === 1 && payload) await scrubSecretArgs(row.id, payload);
  }
  return expired;
}

// ---------------------------------------------------------------- views

/**
 * A secret created by the action (new API key, temporary password) for its owner, once: it is taken
 * from the result message's `revealOnce` (the same one-time store the session reader uses) and
 * masked there, so whichever reads it first (card or chat) is the only one that sees it.
 */
async function takeRevealedSecret(row: Approval): Promise<string | null> {
  if (!row.chatSessionId) return null;
  const message = await db.chatMessage.findFirst({
    where: { sessionId: row.chatSessionId, meta: { contains: `"approvalId":"${row.id}"` }, AND: [{ meta: { contains: "\"revealOnce\"" } }] },
    orderBy: { createdAt: "desc" },
    select: { id: true, content: true, meta: true },
  });
  if (!message?.meta) return null;
  const meta = parseObj<Record<string, unknown>>(message.meta, {});
  const secrets = Array.isArray(meta.revealOnce) ? meta.revealOnce.filter((s): s is string => typeof s === "string") : [];
  if (secrets.length === 0) return null;
  const { revealOnce: _taken, ...rest } = meta;
  void _taken;
  // optimistic: only the reader that still sees the unmasked meta gets the secret
  const { count } = await db.chatMessage.updateMany({
    where: { id: message.id, meta: message.meta },
    data: { content: maskSecrets(message.content, secrets), meta: JSON.stringify(maskSecrets(rest, secrets)) },
  });
  return count === 1 ? secrets.join("\n") : null;
}

/** Live status of a card. The owner's first read after APPROVED carries the one-time secret. */
export async function toActionStatus(row: Approval, viewer?: { userId: string }): Promise<ActionStatus> {
  const state = stateOf(row);
  const decided = !OPEN_STATES.includes(state);
  const secret = state === "APPROVED" && viewer?.userId === row.submittedBy ? await takeRevealedSecret(row) : null;
  return {
    id: row.id,
    state,
    outcome: row.outcome,
    decidedBy: decided ? row.resolvedBy : null,
    decidedAt: decided && row.resolvedAt ? row.resolvedAt.toISOString() : null,
    note: decided ? row.notes : null,
    submittedAt: state === "PROPOSED" || state === "EXPIRED" ? null : row.requestedAt.toISOString(),
    ...(secret ? { secret } : {}),
  };
}

/** The card's proposal part, rebuilt from the stored row. */
export function toActionProposal(row: Approval): ActionProposal {
  const payload = loadActionPayload(row);
  const proposedAt = parseObj<{ proposedAt?: string }>(row.payload, {}).proposedAt;
  return {
    approvalId: row.id,
    state: stateOf(row),
    tool: payload?.tool ?? row.refId,
    title: actionTitle(payload?.tool, row.title),
    needsApproval: payload?.needsApproval ?? true,
    preview: toPreviewView(payload?.preview ?? { changes: [], notes: [] }),
    ...(payload?.sensitive ? { sensitive: true } : {}),
    createdAt: proposedAt ?? row.requestedAt.toISOString(),
  };
}

// ---------------------------------------------------------------- reads

/** Status of the given cards: own rows only; admins may read any AI action. Unknown ids are left out. */
export async function actionStatuses(ids: string[], actor: ActionActor): Promise<ActionStatus[]> {
  const unique = [...new Set(ids.filter((id) => typeof id === "string" && id.length > 0))].slice(0, 100);
  if (unique.length === 0) return [];
  const where: Prisma.ApprovalWhereInput = { id: { in: unique }, type: "AI_ACTION", ...(actor.role === "ADMIN" ? {} : { submittedBy: actor.userId }) };
  await expireStaleProposals(where);
  const rows = await db.approval.findMany({ where });
  return Promise.all(rows.map((row) => toActionStatus(row, actor)));
}

/** Every card of a chat session (oldest first); null when the session is not the actor's. */
export async function listSessionActions(chatSessionId: string, actor: ActionActor): Promise<ActionCard[] | null> {
  const session = await db.chatSession.findUnique({ where: { id: chatSessionId }, select: { userId: true } });
  if (!session || session.userId !== actor.userId) return null;
  const where: Prisma.ApprovalWhereInput = { chatSessionId, type: "AI_ACTION" };
  await expireStaleProposals(where);
  const rows = await db.approval.findMany({ where, orderBy: { requestedAt: "asc" }, take: 200 });
  return Promise.all(rows.map(async (row) => ({ proposal: toActionProposal(row), status: await toActionStatus(row, actor) })));
}

/** `actions {[approvalId]: ActionStatus}` of GET /api/ai/chat/sessions/[id] (DESIGN F6). */
export async function sessionActionStatuses(chatSessionId: string, actor: ActionActor): Promise<Record<string, ActionStatus>> {
  const cards = (await listSessionActions(chatSessionId, actor)) ?? [];
  return Object.fromEntries(cards.map((card) => [card.status.id, card.status]));
}

// ---------------------------------------------------------------- propose

/** Open card of the same user, chat, tool and arguments (a model repeating its call). */
async function findOpenTwin(input: ProposeActionInput): Promise<Approval | null> {
  const rows = await db.approval.findMany({
    where: { type: "AI_ACTION", submittedBy: input.ctx.userId, refId: input.toolName, chatSessionId: input.chatSessionId, status: { in: OPEN_STATES } },
    orderBy: { requestedAt: "desc" },
    take: 20,
  });
  const wanted = stableJson(input.args ?? {});
  return rows.find((row) => stableJson(loadActionPayload(row)?.args ?? {}) === wanted) ?? null;
}

async function announcePending(row: Pick<Approval, "id">, payload: Pick<StoredActionPayload, "userId" | "userName" | "role">, title: string, target: string): Promise<void> {
  const home: Record<ActorRole, string> = { ADMIN: "/admin/approvals", AGENT: "/agent/notifications", USER: "/account/notifications" };
  await notifyAdmins("AI action needs approval", `${payload.userName} (${payload.role}) requests "${title}"${target}. Approve or deny it in the Approval Center.`, "/admin/approvals");
  if (payload.role !== "ADMIN") {
    await notifyUser(payload.userId, "AI request submitted", `Waiting for approval: "${title}"${target}. You will see the result on the card in the chat.`, home[payload.role]);
  }
  await audit("pending_approval", `Submitted "${title}"${target} for approval — ${payload.role} ${payload.userName}`, { approvalId: row.id });
}

/**
 * Turn a write the model asked for into a card. The request is checked first (previewAction: record
 * exists, ownership, allowed values); an invalid request never becomes a card — the reason goes
 * back to the model so it can fix the arguments.
 */
export async function proposeAction(input: ProposeActionInput): Promise<ProposeActionResult> {
  const tool = toolByName(input.toolName);
  if (!tool || !tool.roles.includes(input.ctx.role)) return { ok: false, reason: "The assistant cannot do this for your account." };
  const args = input.args ?? {};
  const preview = await previewAction(input.toolName, args, input.ctx);
  if (!preview.ok) {
    await audit("refused_invalid", `Did not propose ${input.toolName} for ${input.ctx.role} ${input.ctx.userName}: ${preview.errors.join(" ")}`, { tool: input.toolName });
    return { ok: false, reason: preview.errors.join(" ") || "The request is not valid." };
  }
  await expireStaleProposals({ submittedBy: input.ctx.userId });
  const twin = await findOpenTwin(input);
  if (twin) return { ok: true, proposal: toActionProposal(twin), duplicate: true };

  const secrets = secretArgValues(args, tool.secretArgs);
  const storedArgs = protectActionArgs(input.toolName, args);
  const target = preview.target?.label ? ` — ${preview.target.label}` : "";
  const changes = changeLine(preview);
  const state = input.needsApproval ? input.initialState : "PROPOSED";
  const payload: StoredActionPayload & { proposedAt: string } = {
    tool: input.toolName, catalogId: tool.catalogId, args: storedArgs, sessionId: input.chatSessionId, userId: input.ctx.userId, role: input.ctx.role,
    userName: input.ctx.userName, preview: maskSecrets(preview, secrets), assistant: input.assistant, needsApproval: input.needsApproval,
    sensitive: preview.sensitive, argsHash: actionArgsHash(input.toolName, args),
    ...(input.policyVersion ? { policyVersion: input.policyVersion } : {}), proposedAt: new Date().toISOString(),
  };
  const row = await db.approval.create({
    data: {
      type: "AI_ACTION",
      refId: input.toolName,
      // the requester is shown from requestedBy (Approval Center, approvals tool) — not repeated in the title
      title: `${tool.title}${target}`.slice(0, 200),
      summary: `${changes ? `Requested change: ${changes}. ` : ""}Checked in advance${preview.checked ? "" : " (no advance check for this action)"}; nothing is done until it is ${input.needsApproval ? "approved" : "confirmed"}.`,
      payload: JSON.stringify(payload),
      submittedBy: input.ctx.userId,
      source: "AI_AGENT",
      status: state,
      chatSessionId: input.chatSessionId,
    },
  });
  if (state === "PENDING") await announcePending(row, payload, tool.title, target);
  else await audit("proposed", `Proposed "${tool.title}"${target} to ${input.ctx.role} ${input.ctx.userName} for review`, { approvalId: row.id, tool: input.toolName });
  return { ok: true, proposal: toActionProposal(row), duplicate: false };
}

// ---------------------------------------------------------------- decisions

async function current(id: string, actor: ActionActor, message: string, changed = false): Promise<ActionDecisionResult> {
  const row = await db.approval.findUnique({ where: { id } });
  if (!row) return { ok: false, httpStatus: 404, error: "This change was not found." };
  const state = stateOf(row);
  const applying = OPEN_STATES.includes(state) && row.resolvedAt !== null;
  return { ok: true, changed, status: await toActionStatus(row, actor), message, ...(applying ? { applying: true } : {}) };
}

/** After a lost race (conditional update matched nothing): the state someone else produced. */
async function afterRace(id: string, decision: ActionDecision, actor: ActionActor): Promise<ActionDecisionResult> {
  const row = await db.approval.findUnique({ where: { id } });
  if (!row) return { ok: false, httpStatus: 404, error: "This change was not found." };
  const state = stateOf(row);
  if (OPEN_STATES.includes(state) && row.resolvedAt !== null) return current(id, actor, "Already in progress.");
  if (ACTION_TRANSITIONS[decision].to.includes(state)) return current(id, actor, "Already done.");
  return { ok: false, httpStatus: 409, error: conflictMessage(state), status: await toActionStatus(row, actor) };
}

function conflictMessage(state: ActionState): string {
  switch (state) {
    case "EXPIRED": return "This change expired before it was confirmed. Ask the assistant to prepare it again.";
    case "CANCELLED": return "This change was cancelled.";
    case "APPROVED": return "This change has already been carried out.";
    case "FAILED": return "This change was already tried and could not be applied.";
    case "REJECTED": return "This change was denied by an administrator.";
    case "PENDING": return "This change is waiting for an administrator.";
    default: return "This change has not been submitted yet.";
  }
}

async function execute(row: Approval, actor: ActionActor, via: "confirm" | "approve"): Promise<ActionDecisionResult> {
  const claimed = await db.approval.updateMany({ where: { id: row.id, status: "PROPOSED", resolvedAt: null }, data: { resolvedAt: new Date(), resolvedBy: actor.userName } });
  if (claimed.count === 0) return afterRace(row.id, via === "approve" ? "approve" : "confirm", actor);
  let result: AiActionOutcome;
  try {
    result = await executeAiAction(row.id, { name: actor.userName, userId: actor.userId, via });
  } catch (e) {
    const error = errorMessage(e, "Execution failed");
    result = { ok: false, summary: error, outcome: error, error };
  }
  const state: ActionState = result.ok ? "APPROVED" : "FAILED";
  await db.approval.update({ where: { id: row.id }, data: { status: state, outcome: result.outcome, resolvedAt: new Date(), resolvedBy: actor.userName } });
  await audit(via === "approve" ? "approve" : "confirm", `${via === "approve" ? "Approved" : "Confirmed"} AI action "${row.title}" — ${state.toLowerCase()}`, {
    approvalId: row.id, by: actor.userName, userId: actor.userId, ...(result.ok ? {} : { error: result.error }),
  });
  return current(row.id, actor, result.ok ? "Done." : "It could not be applied.", true);
}

async function submit(row: Approval, payload: StoredActionPayload, actor: ActionActor): Promise<ActionDecisionResult> {
  const { count } = await db.approval.updateMany({ where: { id: row.id, status: "PROPOSED", resolvedAt: null }, data: { status: "PENDING", requestedAt: new Date() } });
  if (count === 0) return afterRace(row.id, "submit", actor);
  const label = payload.preview?.target?.label;
  await announcePending(row, payload, actionTitle(payload.tool, row.title), label ? ` — ${label}` : "");
  return current(row.id, actor, "Submitted for approval.", true);
}

async function cancel(row: Approval, payload: StoredActionPayload | null, actor: ActionActor, decision: "cancel" | "withdraw"): Promise<ActionDecisionResult> {
  const withdrawn = row.status === "PENDING";
  const { count } = await db.approval.updateMany({
    where: { id: row.id, status: { in: OPEN_STATES }, resolvedAt: null },
    data: { status: "CANCELLED", resolvedAt: new Date(), resolvedBy: actor.userName, outcome: withdrawn ? "Withdrawn before an administrator decided. Nothing was changed." : "Cancelled. Nothing was changed." },
  });
  if (count === 0) return afterRace(row.id, decision, actor);
  if (payload) await scrubSecretArgs(row.id, payload);
  await audit("cancel", `${withdrawn ? "Withdrew" : "Cancelled"} AI action "${row.title}"`, { approvalId: row.id, by: actor.userName, userId: actor.userId });
  return current(row.id, actor, withdrawn ? "Withdrawn." : "Cancelled.", true);
}

async function adminDecision(row: Approval, actor: ActionActor, decision: "approve" | "deny", note?: string): Promise<ActionDecisionResult> {
  try {
    await resolveApproval({ approvalId: row.id, action: decision === "approve" ? "APPROVE" : "REJECT", notes: note, resolver: actor.userName, resolverId: actor.userId });
  } catch (e) {
    if (e instanceof ServiceError && (e.status === 404 || e.status === 409)) return afterRace(row.id, decision, actor);
    throw e;
  }
  const after = await current(row.id, actor, decision === "approve" ? "Approved." : "Denied.", true);
  if (after.ok && after.status.state === "FAILED") after.message = "Approved, but it could not be applied.";
  return after;
}

/** One decision on one card (POST /api/ai/chat/actions/[id]). */
export async function applyActionDecision(id: string, decision: ActionDecision, actor: ActionActor, note?: string): Promise<ActionDecisionResult> {
  if (!ACTION_DECISIONS.includes(decision)) return { ok: false, httpStatus: 400, error: `decision must be one of ${ACTION_DECISIONS.join(", ")}` };
  await expireStaleProposals({ id });
  const row = await db.approval.findUnique({ where: { id } });
  const isOwner = row?.submittedBy === actor.userId;
  const isAdmin = actor.role === "ADMIN";
  if (!row || row.type !== "AI_ACTION" || (!isOwner && !isAdmin)) return { ok: false, httpStatus: 404, error: "This change was not found." };
  const state = stateOf(row);
  const payload = loadActionPayload(row);

  // an admin's own card: Approve on the review card confirms and approves at once, Deny cancels it
  let move: ActionDecision = decision;
  if (state === "PROPOSED" && isOwner && isAdmin && decision === "deny") move = "cancel";
  const ownerApproves = state === "PROPOSED" && isOwner && isAdmin && decision === "approve";

  const rule = ACTION_TRANSITIONS[move];
  if (rule.who === "owner" && !isOwner) return { ok: false, httpStatus: 403, error: "Only the person who asked for this change can confirm or cancel it." };
  if (rule.who === "admin" && !isAdmin) return { ok: false, httpStatus: 403, error: "Only an administrator can approve or deny changes." };
  if (!ownerApproves) {
    if (rule.to.includes(state)) return current(id, actor, "Already done.");
    if (!rule.from.includes(state)) return { ok: false, httpStatus: 409, error: conflictMessage(state), status: await toActionStatus(row, actor) };
    if (row.resolvedAt !== null) return current(id, actor, "Already in progress.");
  }

  if (move === "cancel" || move === "withdraw") return cancel(row, payload, actor, move);
  if (move === "approve" && !ownerApproves) return adminDecision(row, actor, "approve", note);
  if (move === "deny") return adminDecision(row, actor, "deny", note);

  // confirm / submit / an admin approving their own proposal
  if (!payload) return { ok: false, httpStatus: 409, error: "The stored request is unreadable — ask the assistant to prepare it again." };
  const resolution = await resolvePolicy(actor.userId, actionAssistant(payload));
  if (!resolution.ok) return { ok: false, httpStatus: 403, error: resolution.message };
  const policy = resolution.policy;
  if (payload.role && payload.role !== policy.actorRole) {
    return { ok: false, httpStatus: 403, error: "Your account role no longer matches this request. Ask the assistant to prepare it again." };
  }
  const authorization = authorizeToolForPolicy(policy, payload.tool);
  if (!authorization.ok) {
    if (authorization.code === "FORBIDDEN") {
      await db.approval.updateMany({ where: { id, status: "PROPOSED", resolvedAt: null }, data: { status: "CANCELLED", resolvedAt: new Date(), resolvedBy: "system", outcome: `${authorization.reason} Nothing was changed.` } });
      const after = await db.approval.findUnique({ where: { id } });
      return { ok: false, httpStatus: 403, error: authorization.reason, ...(after ? { status: await toActionStatus(after, actor) } : {}) };
    }
    return { ok: false, httpStatus: 403, error: authorization.reason };
  }
  if (authorization.decision === "APPROVAL" && !ownerApproves) return submit(row, payload, actor);
  return execute(row, actor, ownerApproves ? "approve" : "confirm");
}

/** The same decision on several cards ("Submit all"), one after the other. */
export async function applyActionDecisions(ids: string[], decision: ActionDecision, actor: ActionActor, note?: string): Promise<{ id: string; result: ActionDecisionResult }[]> {
  const unique = [...new Set(ids.filter((id) => typeof id === "string" && id.length > 0))];
  if (unique.length > MAX_BATCH_DECISIONS) throw new ServiceError(`At most ${MAX_BATCH_DECISIONS} changes at once`, 400);
  const out: { id: string; result: ActionDecisionResult }[] = [];
  for (const id of unique) out.push({ id, result: await applyActionDecision(id, decision, actor, note) });
  return out;
}

/** Parse a decision from a request body ("Confirm" / "SUBMIT" accepted). */
export function parseActionDecision(value: unknown): ActionDecision | null {
  const lower = typeof value === "string" ? value.trim().toLowerCase() : "";
  return (ACTION_DECISIONS as readonly string[]).includes(lower) ? (lower as ActionDecision) : null;
}
