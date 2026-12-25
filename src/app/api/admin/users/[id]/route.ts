import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { notifyUser } from "@/lib/notifications/notify";
import { auditLog } from "@/lib/core/audit";
import { AgentLifecycleError, setUserRole, type AgentRole } from "@/lib/services/agents";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * PATCH /api/admin/users/[id] — manage a platform user.
 *
 * body: { action: "suspend" | "unsuspend" | "set-role", role?: "USER"|"AGENT"|"ADMIN" }
 *
 * Guards:
 *  - admins cannot suspend or demote themselves (self lockout protection)
 *  - the last active admin cannot lose the ADMIN role
 * Every action is audit-logged and notifies the affected user.
 */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { user: admin, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const body = (await req.json().catch(() => null)) as {
      action?: string;
      role?: string;
    } | null;
    const action = body?.action || "";

    const target = await db.user.findUnique({
      where: { id },
      select: { id: true, name: true, email: true, role: true, status: true, agentStatus: true },
    });
    if (!target) return NextResponse.json({ error: "User not found." }, { status: 404 });

    if (action === "suspend" || action === "unsuspend") {
      if (target.id === admin.id) {
        return NextResponse.json({ error: "You cannot suspend your own admin account." }, { status: 400 });
      }
      if (target.role === "ADMIN") {
        return NextResponse.json({ error: "Admin accounts cannot be suspended from this endpoint." }, { status: 400 });
      }
      const status = action === "suspend" ? "SUSPENDED" : "ACTIVE";
      await db.user.update({ where: { id }, data: { status } });
      if (status === "SUSPENDED") {
        // Revoke live sessions immediately; page layouts also check status on every request.
        await db.session.deleteMany({ where: { userId: id } });
      }

      await notifyUser(
        id,
        status === "SUSPENDED" ? "Account suspended" : "Account reinstated",
        status === "SUSPENDED"
            ? "Your account has been suspended by an administrator. You can no longer sign in."
            : "Your account has been reinstated — welcome back.",
        undefined,
        "ACCOUNT",
      );

      await auditLog({
        source: "admin",
        action: `user_${action}`,
        message: `${action === "suspend" ? "Suspended" : "Reinstated"} user ${target.email}`,
        meta: { adminId: admin.id, userId: id },
      });

      return NextResponse.json({ ok: true, status });
    }

    if (action === "set-role") {
      const role = body?.role || "";
      if (!["USER", "AGENT", "ADMIN"].includes(role)) {
        return NextResponse.json({ error: "Invalid role." }, { status: 400 });
      }
      if (role !== target.role) {
        if (target.id === admin.id) {
          return NextResponse.json({ error: "You cannot change your own role." }, { status: 400 });
        }
        if (target.role === "ADMIN") {
          const activeAdmins = await db.user.count({ where: { role: "ADMIN", status: "ACTIVE" } });
          if (activeAdmins <= 1) {
            return NextResponse.json({ error: "Cannot demote the last active administrator." }, { status: 400 });
          }
        }
        // role and agentStatus are kept consistent by the agent lifecycle service
        await setUserRole(id, role as AgentRole, { id: admin.id, name: admin.name });
      }
      return NextResponse.json({ ok: true, role });
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("PATCH /api/admin/users/[id] failed:", err);
    return NextResponse.json({ error: "Failed to update the user." }, { status: 500 });
  }
}
