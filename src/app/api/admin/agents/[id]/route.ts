import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";
import { notifyUser } from "@/lib/notify";
import { auditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/admin/agents/[id] — agent lifecycle decisions.
 *
 * body: { action: "approve" | "reject" | "suspend" | "reinstate", note? }
 *
 * Effects:
 *  approve   -> role=AGENT, agentStatus=APPROVED (grants portal access)
 *  reject    -> role stays/becomes USER, agentStatus=REJECTED (+ note to user)
 *  suspend   -> agentStatus=SUSPENDED, all listings -> INACTIVE (portal access revoked immediately)
 *  reinstate -> agentStatus=APPROVED (listings stay INACTIVE; agent reactivates them)
 */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { user: admin, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const body = (await req.json().catch(() => null)) as { action?: string; note?: string } | null;
    const action = body?.action || "";
    const note = (body?.note || "").trim().slice(0, 1000) || null;

    const target = await db.user.findUnique({
      where: { id },
      select: { id: true, name: true, email: true, role: true, status: true, agentStatus: true },
    });
    if (!target) return NextResponse.json({ error: "Agent not found." }, { status: 404 });
    if (target.role === "ADMIN") {
      return NextResponse.json({ error: "Administrators are not managed through the agent lifecycle." }, { status: 400 });
    }

    if (action === "approve") {
      if (target.agentStatus !== "PENDING" && target.agentStatus !== "REJECTED" && target.agentStatus !== "SUSPENDED") {
        return NextResponse.json({ error: "There is no pending application to approve." }, { status: 400 });
      }
      await db.user.update({
        where: { id },
        data: { role: "AGENT", agentStatus: "APPROVED", agentReviewedAt: new Date(), agentReviewNote: note },
      });
      await notifyUser(id, {
        type: "ACCOUNT",
        title: "Agent account approved",
        body: "Congratulations — your agent account is approved. You can now manage listings from the Agent Hub.",
        link: "/agent",
      });
      await auditLog({ source: "admin", action: "agent_approve", message: `Approved agent account ${target.email}`, meta: { adminId: admin.id, userId: id } });
      return NextResponse.json({ ok: true, agentStatus: "APPROVED" });
    }

    if (action === "reject") {
      if (target.agentStatus !== "PENDING") {
        return NextResponse.json({ error: "Only pending applications can be rejected." }, { status: 400 });
      }
      await db.user.update({
        where: { id },
        data: { role: target.role === "AGENT" ? "USER" : target.role, agentStatus: "REJECTED", agentReviewedAt: new Date(), agentReviewNote: note },
      });
      await notifyUser(id, {
        type: "ACCOUNT",
        title: "Agent application rejected",
        body: note || "Your agent application was not approved. You may submit a new application.",
        link: "/account/agent-application",
      });
      await auditLog({ source: "admin", action: "agent_reject", message: `Rejected agent application ${target.email}`, meta: { adminId: admin.id, userId: id, note } });
      return NextResponse.json({ ok: true, agentStatus: "REJECTED" });
    }

    if (action === "suspend") {
      if (target.agentStatus !== "APPROVED") {
        return NextResponse.json({ error: "Only approved agents can be suspended." }, { status: 400 });
      }
      // revoke portal access + deactivate all their listings
      await db.user.update({
        where: { id },
        data: { agentStatus: "SUSPENDED", agentReviewedAt: new Date(), agentReviewNote: note },
      });
      await db.property.updateMany({ where: { agentId: id, status: { in: ["ACTIVE", "PENDING"] } }, data: { status: "INACTIVE" } });
      await notifyUser(id, {
        type: "ACCOUNT",
        title: "Agent account suspended",
        body: note || "Your agent account has been suspended. Your listings are deactivated and portal access is revoked.",
      });
      await auditLog({ source: "admin", action: "agent_suspend", message: `Suspended agent ${target.email} and deactivated listings`, meta: { adminId: admin.id, userId: id, note } });
      return NextResponse.json({ ok: true, agentStatus: "SUSPENDED" });
    }

    if (action === "reinstate") {
      if (target.agentStatus !== "SUSPENDED") {
        return NextResponse.json({ error: "Only suspended agents can be reinstated." }, { status: 400 });
      }
      await db.user.update({
        where: { id },
        data: { agentStatus: "APPROVED", agentReviewedAt: new Date(), agentReviewNote: note },
      });
      await notifyUser(id, {
        type: "ACCOUNT",
        title: "Agent account reinstated",
        body: "Your agent account has been reinstated. Your listings remain inactive — reactivate them from My Listings.",
        link: "/agent/listings",
      });
      await auditLog({ source: "admin", action: "agent_reinstate", message: `Reinstated agent ${target.email}`, meta: { adminId: admin.id, userId: id } });
      return NextResponse.json({ ok: true, agentStatus: "APPROVED" });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    console.error("PATCH /api/admin/agents/[id] failed:", err);
    return NextResponse.json({ error: "Failed to update the agent." }, { status: 500 });
  }
}
