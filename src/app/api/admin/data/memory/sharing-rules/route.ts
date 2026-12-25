/**
 * [INPUT]: depends on requireAdminFresh, agency sharing rule services, and auditLog
 * [OUTPUT]: GET lists agencies, memberships, permissions and unassigned approved agents; PATCH toggles agency sharing, member share permission, or assigns an agent to an agency with an audit row
 * [POS]: admin-only governance API for agency memory sharing rules; no fact values are read or returned
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { auditLog } from "@/lib/core/audit";
import {
  assignAgencyMembership,
  listAgencySharingRules,
  setAgencyMemberSharing,
  setAgencySharingEnabled,
} from "@/features/memory/agency";

export const dynamic = "force-dynamic";

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function GET() {
  const { error } = await requireAdminFresh();
  if (error) return error;
  const payload = await listAgencySharingRules();
  return NextResponse.json(payload);
}

export async function PATCH(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const action = text(body.action);
  const reason = text(body.reason).slice(0, 300) || null;
  try {
    if (action === "setAgencySharing") {
      const agencyId = text(body.agencyId);
      if (!agencyId || typeof body.enabled !== "boolean") return NextResponse.json({ error: "agencyId and enabled are required." }, { status: 400 });
      const updated = await setAgencySharingEnabled(agencyId, body.enabled);
      if (!updated) return NextResponse.json({ error: "Agency not found." }, { status: 404 });
      await auditLog({
        source: "admin",
        action: "memory_sharing_rule_update",
        message: `Admin ${body.enabled ? "enabled" : "disabled"} agency memory sharing for agency ${agencyId}`,
        meta: { adminId: user.id, by: user.name, agencyId, enabled: body.enabled, reason },
      });
      return NextResponse.json({ ok: true });
    }
    if (action === "setMemberPermission") {
      const userId = text(body.userId);
      if (!userId || typeof body.canShareMemory !== "boolean") return NextResponse.json({ error: "userId and canShareMemory are required." }, { status: 400 });
      const updated = await setAgencyMemberSharing(userId, body.canShareMemory);
      if (!updated) return NextResponse.json({ error: "Agency membership not found." }, { status: 404 });
      await auditLog({
        source: "admin",
        action: "memory_sharing_rule_update",
        message: `Admin ${body.canShareMemory ? "granted" : "revoked"} agency memory sharing permission for user ${userId}`,
        meta: { adminId: user.id, by: user.name, userId, canShareMemory: body.canShareMemory, reason },
      });
      return NextResponse.json({ ok: true });
    }
    if (action === "assignMember") {
      const userId = text(body.userId);
      const agencyName = text(body.agencyName);
      const result = await assignAgencyMembership({ userId, agencyName, canShareMemory: body.canShareMemory === true });
      if (!result.ok) return NextResponse.json({ error: result.error ?? "Could not assign agency membership." }, { status: 400 });
      await auditLog({
        source: "admin",
        action: "memory_sharing_rule_update",
        message: `Admin assigned user ${userId} to agency ${agencyName}`,
        meta: { adminId: user.id, by: user.name, userId, agencyName, canShareMemory: body.canShareMemory === true, reason },
      });
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "Unknown sharing rule action." }, { status: 400 });
  } catch (e) {
    console.error("PATCH /api/admin/data/memory/sharing-rules failed:", e);
    return NextResponse.json({ error: "Could not update agency sharing rules." }, { status: 500 });
  }
}
