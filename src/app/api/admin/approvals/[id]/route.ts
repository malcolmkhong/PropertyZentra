import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// PATCH /api/admin/approvals/[id] — { action: "APPROVE" | "REJECT", notes? }
// Approves/rejects with REAL side effects on the referenced record.
export async function PATCH(req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const body = (await req.json()) as Record<string, unknown>;
    const action = String(body.action ?? "").toUpperCase();
    if (action !== "APPROVE" && action !== "REJECT") {
      return NextResponse.json({ error: "action must be APPROVE or REJECT" }, { status: 400 });
    }

    const approval = await db.approval.findUnique({ where: { id } });
    if (!approval) return NextResponse.json({ error: "Approval not found" }, { status: 404 });
    if (approval.status !== "PENDING") {
      return NextResponse.json({ error: `Approval already resolved (${approval.status.toLowerCase()})` }, { status: 409 });
    }

    const approve = action === "APPROVE";
    const nextStatus = approve ? "APPROVED" : "REJECTED";

    // Real side effects per type. MARKET_DATA / TRANSACTION are informational (payload snapshots).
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
          // MARKET_DATA, TRANSACTION: informational — no structural change
          break;
      }
    };

    let sideEffectNote: string | null = null;
    try {
      await applySideEffect();
    } catch {
      // Referenced record may not exist (e.g. resolved seeded entries) — still resolve the approval.
      sideEffectNote = `Side effect skipped: referenced ${approval.type.toLowerCase()} record "${approval.refId}" was not found`;
      await db.systemLog.create({
        data: {
          level: "WARN", source: "admin", action: "approval_side_effect",
          message: `Approval ${approval.id} side effect skipped — ${approval.type} refId "${approval.refId}" not found`,
          meta: JSON.stringify({ approvalId: approval.id, type: approval.type, refId: approval.refId, by: user.name }),
        },
      });
    }

    const providedNotes = typeof body.notes === "string" ? body.notes.trim() : "";
    const baseNotes = providedNotes || approval.notes || "";
    const finalNotes = sideEffectNote
      ? [baseNotes, `[${sideEffectNote}]`].filter(Boolean).join(" ")
      : baseNotes || null;

    const updated = await db.approval.update({
      where: { id },
      data: {
        status: nextStatus,
        notes: finalNotes,
        resolvedAt: new Date(),
        resolvedBy: user.name || "admin",
      },
    });

    await db.systemLog.create({
      data: {
        level: "AUDIT", source: "admin", action: approve ? "approve" : "reject",
        message: `Approval ${nextStatus.toLowerCase()}: ${approval.type} "${approval.title}" (${approval.submittedBy})`,
        meta: JSON.stringify({
          approvalId: id, type: approval.type, refId: approval.refId,
          sideEffect: sideEffectNote ? "skipped (record missing)" : "applied", by: user.name,
        }),
      },
    });

    return NextResponse.json({ item: updated });
  } catch (e) {
    console.error("PATCH /api/admin/approvals/[id]", e);
    return NextResponse.json({ error: "Failed to resolve approval" }, { status: 500 });
  }
}
