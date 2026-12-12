/**
 * Shared approval resolution — used by the Approval Center PATCH route and by
 * the AI assistant's approval_decide tool. Approving applies REAL side effects
 * on the referenced record; AI_ACTION approvals additionally execute the stored
 * tool call (chat follow-up) via the AI action runner.
 */
import { db } from "@/lib/db";
import { executeAiAction, rejectAiAction } from "@/lib/ai/action-runner";

export type ResolveArgs = {
  approvalId: string;
  action: "APPROVE" | "REJECT";
  notes?: string;
  resolver: string; // admin display name
};

export type ResolveResult = {
  status: "APPROVED" | "REJECTED";
  summary: string; // human-readable outcome incl. AI action results
  sideEffectNote: string | null;
};

export async function resolveApproval(args: ResolveArgs): Promise<ResolveResult> {
  const approval = await db.approval.findUnique({ where: { id: args.approvalId } });
  if (!approval) throw new Error("Approval not found");
  if (approval.status !== "PENDING") throw new Error(`Approval already resolved (${approval.status.toLowerCase()})`);

  const approve = args.action === "APPROVE";
  const nextStatus = approve ? "APPROVED" : "REJECTED";

  // AI action approvals: execute (or drop) the stored tool call first so the
  // result can be recorded and pushed back into the requester's chat.
  let aiActionSummary: string | null = null;
  if (approval.type === "AI_ACTION") {
    if (approve) {
      aiActionSummary = await executeAiAction(approval.id);
    } else {
      aiActionSummary = await rejectAiAction(approval.id);
    }
  }

  const applySideEffect = async (): Promise<void> => {
    switch (approval.type) {
      case "PROPERTY":
        if (approve) {
          await db.property.update({ where: { id: approval.refId }, data: { status: "ACTIVE", verification: "VERIFIED" } });
        } else {
          await db.property.update({ where: { id: approval.refId }, data: { status: "INACTIVE" } });
        }
        break;
      case "PROJECT":
        if (approve) {
          await db.project.update({ where: { id: approval.refId }, data: { status: "ACTIVE", verified: true } });
        }
        break;
      case "BLOG":
        if (approve) {
          await db.blogPost.update({ where: { id: approval.refId }, data: { status: "PUBLISHED", publishedAt: new Date() } });
        } else {
          await db.blogPost.update({ where: { id: approval.refId }, data: { status: "ARCHIVED" } });
        }
        break;
      case "NEWS":
        if (approve) {
          await db.newsArticle.update({ where: { id: approval.refId }, data: { status: "PUBLISHED", verifiedAt: new Date() } });
        } else {
          await db.newsArticle.update({ where: { id: approval.refId }, data: { status: "ARCHIVED" } });
        }
        break;
      default:
        // MARKET_DATA, TRANSACTION, AI_ACTION: no structural change here
        break;
    }
  };

  let sideEffectNote: string | null = null;
  if (approval.type !== "AI_ACTION") {
    try {
      await applySideEffect();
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
  }

  const providedNotes = args.notes?.trim() ?? "";
  const baseNotes = providedNotes || approval.notes || "";
  const finalNotes = sideEffectNote ? [baseNotes, `[${sideEffectNote}]`].filter(Boolean).join(" ") : baseNotes || null;

  await db.approval.update({
    where: { id: approval.id },
    data: {
      status: nextStatus,
      notes: finalNotes,
      resolvedAt: new Date(),
      resolvedBy: args.resolver,
    },
  });

  await db.systemLog.create({
    data: {
      level: "AUDIT", source: "admin", action: approve ? "approve" : "reject",
      message: `Approval ${nextStatus.toLowerCase()}: ${approval.type} "${approval.title}" (${approval.submittedBy})`,
      meta: JSON.stringify({
        approvalId: approval.id, type: approval.type, refId: approval.refId,
        sideEffect: sideEffectNote ? "skipped (record missing)" : "applied", by: args.resolver,
      }),
    },
  });

  const summary = approval.type === "AI_ACTION"
    ? aiActionSummary ?? `AI action ${nextStatus.toLowerCase()}.`
    : `${nextStatus}: ${approval.type} "${approval.title}"${sideEffectNote ? ` — ${sideEffectNote}` : ""}`;

  return { status: nextStatus, summary, sideEffectNote };
}
