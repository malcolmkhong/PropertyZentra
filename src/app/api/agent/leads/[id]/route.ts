import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAgent } from "@/lib/session";
import { auditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

export const LEAD_SOURCES = ["MANUAL", "WALK_IN", "REFERRAL", "PORTAL", "OTHER"] as const;
export const LEAD_STATUSES = ["NEW", "CONTACTED", "QUALIFIED", "CONVERTED", "LOST"] as const;

function cleanOptional(v: unknown, max = 120): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
}

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/agent/leads/[id] — fetch an OWN lead.
 * Ownership boundary: lead.agentId must equal the session agent.
 */
export async function GET(_req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireAgent();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const lead = await db.lead.findUnique({ where: { id } });
    if (!lead) return NextResponse.json({ error: "Lead not found." }, { status: 404 });
    if (lead.agentId !== user.id) {
      return NextResponse.json({ error: "You can only access your own leads." }, { status: 403 });
    }
    return NextResponse.json({ lead });
  } catch (err) {
    console.error("GET /api/agent/leads/[id] failed:", err);
    return NextResponse.json({ error: "Failed to load the lead." }, { status: 500 });
  }
}

/**
 * PATCH /api/agent/leads/[id] — update an OWN lead (fields and/or status).
 * Ownership boundary: lead.agentId must equal the session agent.
 */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireAgent();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const lead = await db.lead.findUnique({ where: { id } });
    if (!lead) return NextResponse.json({ error: "Lead not found." }, { status: 404 });
    if (lead.agentId !== user.id) {
      return NextResponse.json({ error: "You can only access your own leads." }, { status: 403 });
    }

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

    const data: {
      name?: string;
      email?: string | null;
      phone?: string | null;
      source?: string;
      status?: string;
      interest?: string | null;
      notes?: string | null;
    } = {};

    if ("name" in body) {
      const name = cleanOptional(body.name, 80);
      if (!name) return NextResponse.json({ error: "Name is required." }, { status: 400 });
      data.name = name;
    }
    if ("email" in body) {
      const email = cleanOptional(body.email, 120);
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
      }
      data.email = email;
    }
    if ("phone" in body) {
      const phone = cleanOptional(body.phone, 30);
      if (phone && !/^[+\d][\d\s\-()]{5,}$/.test(phone)) {
        return NextResponse.json({ error: "Please enter a valid phone number." }, { status: 400 });
      }
      data.phone = phone;
    }
    if ("source" in body) {
      if (typeof body.source !== "string" || !(LEAD_SOURCES as readonly string[]).includes(body.source)) {
        return NextResponse.json({ error: "Invalid source." }, { status: 400 });
      }
      data.source = body.source;
    }
    if ("status" in body) {
      if (typeof body.status !== "string" || !(LEAD_STATUSES as readonly string[]).includes(body.status)) {
        return NextResponse.json({ error: "Invalid status." }, { status: 400 });
      }
      data.status = body.status;
    }
    if ("interest" in body) data.interest = cleanOptional(body.interest, 200);
    if ("notes" in body) data.notes = cleanOptional(body.notes, 2000);

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
    }

    const updated = await db.lead.update({ where: { id }, data });

    if (data.status && data.status !== lead.status) {
      await auditLog({
        source: "agent",
        action: "lead.status",
        message: `Agent ${user.email} moved lead "${updated.name}" ${lead.status} → ${updated.status}`,
        meta: { leadId: id, agentId: user.id, from: lead.status, to: updated.status },
      });
    }

    return NextResponse.json({ lead: updated });
  } catch (err) {
    console.error("PATCH /api/agent/leads/[id] failed:", err);
    return NextResponse.json({ error: "Failed to update the lead." }, { status: 500 });
  }
}

/**
 * DELETE /api/agent/leads/[id] — remove an OWN lead.
 */
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireAgent();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const lead = await db.lead.findUnique({ where: { id } });
    if (!lead) return NextResponse.json({ error: "Lead not found." }, { status: 404 });
    if (lead.agentId !== user.id) {
      return NextResponse.json({ error: "You can only access your own leads." }, { status: 403 });
    }

    await db.lead.delete({ where: { id } });

    await auditLog({
      source: "agent",
      action: "lead.delete",
      message: `Agent ${user.email} deleted lead "${lead.name}"`,
      meta: { leadId: id, agentId: user.id },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/agent/leads/[id] failed:", err);
    return NextResponse.json({ error: "Failed to delete the lead." }, { status: 500 });
  }
}
