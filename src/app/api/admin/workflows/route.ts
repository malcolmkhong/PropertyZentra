import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";

export const dynamic = "force-dynamic";

const TRIGGERS = ["MANUAL", "SCHEDULE"];
const STATUSES = ["ACTIVE", "PAUSED"];

function toStringArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  if (typeof v === "string") return v.split(",").map((x) => x.trim()).filter(Boolean);
  return [];
}

function parseSteps(v: unknown): { agentKey: string; params: Record<string, unknown> }[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((s) => {
      const item = (s ?? {}) as { agentKey?: unknown; params?: unknown };
      const agentKey = String(item.agentKey ?? "").trim();
      if (!agentKey) return null;
      const params = (item.params && typeof item.params === "object" ? item.params : {}) as Record<string, unknown>;
      return { agentKey, params };
    })
    .filter((s): s is { agentKey: string; params: Record<string, unknown> } => s !== null);
}

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

// GET /api/admin/workflows — workflows incl. latest 5 runs each
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const sp = req.nextUrl.searchParams;
    const pageSize = Math.min(100, Math.max(1, Number(sp.get("pageSize")) || 100));
    const items = await db.workflow.findMany({
      orderBy: { createdAt: "asc" },
      take: pageSize,
      include: { runs: { orderBy: { startedAt: "desc" }, take: 5 } },
    });
    return NextResponse.json({ items, total: items.length, page: 1, pageSize });
  } catch (e) {
    console.error("GET /api/admin/workflows", e);
    return NextResponse.json({ error: "Failed to load workflows" }, { status: 500 });
  }
}

// POST /api/admin/workflows
export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const name = String(body.name ?? "").trim();
    if (!name) return NextResponse.json({ error: "Name is required" }, { status: 400 });

    const trigger = TRIGGERS.includes(String(body.trigger)) ? String(body.trigger) : "MANUAL";
    const intervalMinutes = trigger === "SCHEDULE" ? clampInt(body.intervalMinutes, 1, 10080, 60) : null;
    const steps = parseSteps(body.steps);
    if (steps.length === 0) {
      return NextResponse.json({ error: "At least one agent step is required" }, { status: 400 });
    }

    const workflow = await db.workflow.create({
      data: {
        name,
        description: body.description ? String(body.description).trim() || null : null,
        trigger,
        intervalMinutes,
        status: STATUSES.includes(String(body.status)) ? String(body.status) : "ACTIVE",
        requireApproval: body.requireApproval === undefined ? true : Boolean(body.requireApproval),
        timeoutMinutes: clampInt(body.timeoutMinutes, 1, 240, 10),
        maxRetries: clampInt(body.maxRetries, 0, 10, 1),
        steps: JSON.stringify(steps),
        sourceNames: JSON.stringify(toStringArray(body.sourceNames)),
        nextRunAt: trigger === "SCHEDULE" && intervalMinutes ? new Date(Date.now() + intervalMinutes * 60000) : null,
      },
      include: { runs: { orderBy: { startedAt: "desc" }, take: 5 } },
    });

    await db.systemLog.create({
      data: {
        level: "AUDIT", source: "admin", action: "workflow_create",
        message: `Workflow created: ${workflow.name} (${workflow.trigger}${intervalMinutes ? `, every ${intervalMinutes} min` : ""}, ${steps.length} steps)`,
        meta: JSON.stringify({ id: workflow.id, by: user.name }),
      },
    });

    return NextResponse.json({ item: workflow }, { status: 201 });
  } catch (e) {
    console.error("POST /api/admin/workflows", e);
    return NextResponse.json({ error: "Failed to create workflow" }, { status: 500 });
  }
}
