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

/**
 * GET /api/agent/leads — the agent's OWN leads.
 * Ownership boundary: where agentId = session user (enforced in the query).
 */
export async function GET() {
  const { user, error } = await requireAgent();
  if (error) return error;

  try {
    const leads = await db.lead.findMany({
      where: { agentId: user.id },
      orderBy: { updatedAt: "desc" },
    });
    return NextResponse.json({ leads });
  } catch (err) {
    console.error("GET /api/agent/leads failed:", err);
    return NextResponse.json({ error: "Failed to load your leads." }, { status: 500 });
  }
}

/**
 * POST /api/agent/leads — create a lead owned by the session agent.
 */
export async function POST(req: NextRequest) {
  const { user, error } = await requireAgent();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

    const name = cleanOptional(body.name, 80);
    if (!name) return NextResponse.json({ error: "Name is required." }, { status: 400 });

    const email = cleanOptional(body.email, 120);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }
    const phone = cleanOptional(body.phone, 30);
    if (phone && !/^[+\d][\d\s\-()]{5,}$/.test(phone)) {
      return NextResponse.json({ error: "Please enter a valid phone number." }, { status: 400 });
    }

    const source = typeof body.source === "string" && (LEAD_SOURCES as readonly string[]).includes(body.source)
      ? body.source
      : "MANUAL";
    const status = typeof body.status === "string" && (LEAD_STATUSES as readonly string[]).includes(body.status)
      ? body.status
      : "NEW";

    const lead = await db.lead.create({
      data: {
        agentId: user.id,
        name,
        email,
        phone,
        source,
        status,
        interest: cleanOptional(body.interest, 200),
        notes: cleanOptional(body.notes, 2000),
      },
    });

    await auditLog({
      source: "agent",
      action: "lead.create",
      message: `Agent ${user.email} created lead "${lead.name}"`,
      meta: { leadId: lead.id, agentId: user.id },
    });

    return NextResponse.json({ lead }, { status: 201 });
  } catch (err) {
    console.error("POST /api/agent/leads failed:", err);
    return NextResponse.json({ error: "Failed to create the lead." }, { status: 500 });
  }
}
