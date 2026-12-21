/**
 * [INPUT]: depends on approval tables, the AI action runner and public cache invalidation
 * [OUTPUT]: exports approval resolution and side-effect application
 * [POS]: shared approval service for approvals center, approval_decide and inline cards; AI_ACTION execution delegates to executeAiAction, which revalidates current policy before writing
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
/**
 * Shared approval resolution — used by the Approval Center PATCH route, the AI assistant's
 * approval_decide tool and the inline Approve / Deny of the Console Assistant's action cards
 * (src/lib/ai/assistants/actions.ts). Approving applies REAL side effects on the referenced record;
 * AI_ACTION approvals execute the stored tool call via the AI action runner.
 *
 * Race-safe: a decision first claims the row with a conditional update (status PENDING and not yet
 * claimed), so two admins — or two tabs — can never both decide; the loser gets "already resolved".
 */
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { executeAiAction, loadActionPayload, rejectAiAction } from "@/lib/ai/action-runner";
import { actionAssistant } from "@/lib/ai/policy";
import { ASSISTANT_DEFAULT_NAMES } from "@/lib/ai/assistants/defaults";
import { ServiceError } from "@/lib/services/service-utils";
import { queueNewMatches } from "@/lib/services/new-match-queue";
import { invalidatePublicCache, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { isLicenseVerificationActive } from "@/lib/auth/permissions";
import { notifyUser } from "@/lib/notifications/notify";

/**
 * PROPOSED: a chat card waiting for its owner (Confirm / Submit for approval);
 * PENDING: waiting for an admin; APPROVED / REJECTED: decided; FAILED: approved or confirmed, but
 * running it failed; CANCELLED: cancelled or withdrawn by the owner; EXPIRED: never confirmed.
 */
export const APPROVAL_STATUSES = ["PROPOSED", "PENDING", "APPROVED", "REJECTED", "FAILED", "CANCELLED", "EXPIRED"];
/** Drafts and closed-without-decision rows: hidden from the Approval Center unless "Show drafts" is on. */
export const DRAFT_APPROVAL_STATUSES = ["PROPOSED", "CANCELLED", "EXPIRED"];
/** The Approval Center's default "All": every row an admin had to look at. */
export const QUEUE_APPROVAL_STATUSES = APPROVAL_STATUSES.filter((s) => !DRAFT_APPROVAL_STATUSES.includes(s));
export const APPROVAL_TYPES = ["PROPERTY", "PROJECT", "BLOG", "NEWS", "TRANSACTION", "MARKET_DATA", "AI_ACTION"];

export type ResolveArgs = {
  approvalId: string;
  action: "APPROVE" | "REJECT";
  notes?: string;
  resolver: string; // admin display name
  /** the deciding admin's user id (no "decided" notification to yourself) */
  resolverId?: string;
};

export type ResolveResult = {
  status: "APPROVED" | "REJECTED" | "FAILED";
  summary: string; // human-readable outcome incl. AI action results
  sideEffectNote: string | null;
};

/** Built-in requesters that are not user ids. */
const SYSTEM_REQUESTERS: Record<string, string> = { ai_chat: "AI assistant", admin: "Admin" };

/**
 * Display names for Approval.submittedBy values: a user id becomes the person's name (role),
 * a copilot key the copilot's name; anything else is shown as stored.
 */
export async function requesterNames(submittedBy: string[]): Promise<Record<string, string>> {
  const ids = [...new Set(submittedBy)];
  const [users, copilots] = await Promise.all([
    db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, role: true } }),
    db.aiAgent.findMany({ where: { key: { in: ids } }, select: { key: true, name: true } }),
  ]);
  const names: Record<string, string> = {};
  for (const id of ids) names[id] = SYSTEM_REQUESTERS[id] ?? id;
  for (const c of copilots) names[c.key] = `${c.name} (copilot)`;
  for (const u of users) names[u.id] = `${u.name} (${u.role.toLowerCase()})`;
  return names;
}

/** Approval rows with a readable `requester` next to the raw submittedBy. */
export async function withRequesterNames<T extends { submittedBy: string }>(rows: T[]): Promise<(T & { requester: string })[]> {
  const names = await requesterNames(rows.map((r) => r.submittedBy));
  return rows.map((r) => ({ ...r, requester: names[r.submittedBy] ?? r.submittedBy }));
}

/**
 * The assistant an AI action came from ("Console Assistant"; null for other rows): stored with
 * the request since W7, derived from the requester's role for older rows.
 */
export function withAssistantNames<T extends { type: string; payload: string | null }>(rows: T[]): (T & { assistant: string | null })[] {
  return rows.map((row) => {
    if (row.type !== "AI_ACTION") return { ...row, assistant: null };
    const payload = loadActionPayload(row);
    return { ...row, assistant: payload ? ASSISTANT_DEFAULT_NAMES[actionAssistant(payload)] : null };
  });
}

/**
 * Close pending Approval Center rows for a record that was published / archived
 * directly (admin editor, AI assistant or the scheduler), so a later approve or
 * reject cannot flip it again.
 */
export async function closePendingApprovals(type: "BLOG" | "NEWS", refId: string, status: "APPROVED" | "REJECTED", resolvedBy: string, note: string): Promise<number> {
  const { count } = await db.approval.updateMany({
    where: { type, refId, status: "PENDING", resolvedAt: null },
    data: { status, notes: note, resolvedAt: new Date(), resolvedBy },
  });
  return count;
}

/**
 * Claim a PENDING row for one decision (conditional update). Throws 404 / 409 when it is gone,
 * already decided, or being decided right now by someone else.
 */
async function claimPending(approvalId: string, resolver: string): Promise<void> {
  const claimed = await db.approval.updateMany({ where: { id: approvalId, status: "PENDING", resolvedAt: null }, data: { resolvedAt: new Date(), resolvedBy: resolver } });
  if (claimed.count === 1) return;
  const current = await db.approval.findUnique({ where: { id: approvalId }, select: { status: true, resolvedBy: true } });
  if (!current) throw new ServiceError("Approval not found", 404);
  if (current.status === "PENDING") throw new ServiceError(`Approval already being resolved by ${current.resolvedBy ?? "another administrator"}`, 409);
  if (current.status === "PROPOSED") throw new ServiceError("This request has not been submitted by its requester yet", 409);
  throw new ServiceError(`Approval already resolved (${current.status.toLowerCase()})`, 409);
}

/** Structural side effect of a non-AI approval on the referenced record. */
async function applySideEffect(type: string, refId: string, approve: boolean): Promise<void> {
  switch (type) {
    case "PROPERTY": {
      const property = await db.property.update({
        where: { id: refId },
        data: approve ? { status: "ACTIVE", verification: "VERIFIED" } : { status: "INACTIVE" },
        select: { id: true, title: true, agentId: true },
      });
      if (property.agentId) {
        await notifyUser(
          property.agentId,
          approve ? "Listing approved" : "Listing not approved",
          approve ? `"${property.title}" is now live on the platform.` : `"${property.title}" was not approved by the moderation team.`,
          "/agent/listings",
          "LISTING",
        );
      }
      // saved-search watchers hear about the new listing from the scheduler tick; queueing never throws
      if (approve) await queueNewMatches([refId]);
      invalidatePublicCache(PUBLIC_CACHE_TAGS.properties);
      break;
    }
    case "PROJECT":
      if (approve) await db.project.update({ where: { id: refId }, data: { status: "ACTIVE", verified: true } });
      invalidatePublicCache(PUBLIC_CACHE_TAGS.projects);
      break;
    case "BLOG":
      await db.blogPost.update({ where: { id: refId }, data: approve ? { status: "PUBLISHED", publishedAt: new Date() } : { status: "ARCHIVED" } });
      invalidatePublicCache(PUBLIC_CACHE_TAGS.content);
      break;
    case "NEWS":
      await db.newsArticle.update({ where: { id: refId }, data: approve ? { status: "PUBLISHED", verifiedAt: new Date() } : { status: "ARCHIVED" } });
      invalidatePublicCache(PUBLIC_CACHE_TAGS.content);
      break;
    default:
      // MARKET_DATA, TRANSACTION, AI_ACTION: no structural change here
      break;
  }
}

export async function resolveApproval(args: ResolveArgs): Promise<ResolveResult> {
  const preflight = await db.approval.findUnique({ where: { id: args.approvalId } });
  if (!preflight) throw new ServiceError("Approval not found", 404);
  if (args.action === "APPROVE" && preflight.type === "PROPERTY") {
    const property = await db.property.findUnique({
      where: { id: preflight.refId },
      select: { agentId: true, agent: { select: { role: true, status: true, agentStatus: true, licenseVerificationStatus: true, licenseVerificationExpiresAt: true } } },
    });
    if (property?.agentId) {
      const agent = property.agent;
      if (!agent || agent.role !== "AGENT" || agent.status !== "ACTIVE" || agent.agentStatus !== "APPROVED" || !isLicenseVerificationActive(agent)) {
        throw new ServiceError("This listing's agent is not active and LPEPH-verified; the listing cannot go live.", 409);
      }
    }
  }
  await claimPending(args.approvalId, args.resolver);
  const approval = await db.approval.findUnique({ where: { id: args.approvalId } });
  if (!approval) throw new ServiceError("Approval not found", 404);

  const approve = args.action === "APPROVE";
  const providedNotes = args.notes?.trim() ?? "";
  let nextStatus: ResolveResult["status"] = approve ? "APPROVED" : "REJECTED";

  // AI action approvals: execute (or drop) the stored tool call so the result can be recorded and
  // pushed back into the requester's chat.
  let aiActionSummary: string | null = null;
  let executionError: string | null = null;
  let outcome: string | null = null;
  if (approval.type === "AI_ACTION") {
    try {
      if (approve) {
        const result = await executeAiAction(approval.id, { name: args.resolver, userId: args.resolverId, via: "approve" });
        aiActionSummary = result.summary;
        outcome = result.outcome;
        if (!result.ok) {
          nextStatus = "FAILED";
          executionError = result.error;
        }
      } else {
        aiActionSummary = await rejectAiAction(approval.id, { name: args.resolver, userId: args.resolverId }, providedNotes);
        outcome = providedNotes || "Denied by an administrator. Nothing was changed.";
      }
    } catch (e) {
      // never leave a claimed row half-decided
      await db.approval.update({ where: { id: approval.id }, data: { resolvedAt: null, resolvedBy: null } }).catch(() => {});
      throw e;
    }
  }

  let sideEffectNote: string | null = null;
  if (approval.type !== "AI_ACTION") {
    try {
      await applySideEffect(approval.type, approval.refId, approve);
    } catch {
      // Referenced record may not exist (e.g. resolved seeded entries) — still resolve the approval.
      sideEffectNote = `Side effect skipped: referenced ${approval.type.toLowerCase()} record "${approval.refId}" was not found`;
      await db.systemLog.create({
        data: {
          level: "WARN", source: "admin", action: "approval_side_effect",
          message: `Approval ${approval.id} side effect skipped — ${approval.type} refId "${approval.refId}" not found`,
          meta: JSON.stringify({ approvalId: approval.id, type: approval.type, refId: approval.refId, by: args.resolver }),
        },
      });
    }
    outcome = sideEffectNote;
  }

  await db.approval.update({
    where: { id: approval.id },
    data: { status: nextStatus, notes: providedNotes || approval.notes || null, outcome, resolvedAt: new Date(), resolvedBy: args.resolver },
  });

  await auditLog({ source: "admin", action: approve ? "approve" : "reject", message: `Approval ${nextStatus.toLowerCase()}: ${approval.type} "${approval.title}" (${approval.submittedBy})`, meta: {
    approvalId: approval.id, type: approval.type, refId: approval.refId,
    sideEffect: executionError ? "failed" : sideEffectNote ? "skipped (record missing)" : "applied", by: args.resolver,
    ...(args.resolverId ? { adminId: args.resolverId } : {}),
    ...(executionError ? { error: executionError } : {}),
  } });

  const summary = approval.type === "AI_ACTION"
    ? aiActionSummary ?? `AI action ${nextStatus.toLowerCase()}.`
    : `${nextStatus}: ${approval.type} "${approval.title}"${sideEffectNote ? ` — ${sideEffectNote}` : ""}`;

  return { status: nextStatus, summary, sideEffectNote };
}
