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

type RouteContext = { params: Promise<{ id: string }> };

// PATCH /api/admin/workflows/[id]
export async function PATCH(req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const existing = await db.workflow.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Workflow not found" }, { status: 404 });

    const body = (await req.json()) as Record<string, unknown>;
    const data: Record<string, unknown> = {};

    if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim();
    if ("description" in body) data.description = body.description ? String(body.description).trim() || null : null;

    const triggerChanged = TRIGGERS.includes(String(body.trigger)) && String(body.trigger) !== existing.trigger;
    if (triggerChanged) data.trigger = String(body.trigger);

    let intervalChanged = false;
    if ("intervalMinutes" in body) {
      const interval = body.intervalMinutes === null ? null : clampInt(body.intervalMinutes, 1, 10080, 60);
      if (interval !== existing.intervalMinutes) intervalChanged = true;
      data.intervalMinutes = interval;
    }
    if (intervalChanged === false && triggerChanged && data.trigger === "SCHEDULE" && existing.intervalMinutes) {
      // switched to SCHEDULE without an interval change — keep existing interval
      data.intervalMinutes = existing.intervalMinutes;
    }

    if (STATUSES.includes(String(body.status))) data.status = String(body.status);
    if ("requireApproval" in body) data.requireApproval = Boolean(body.requireApproval);
    if ("timeoutMinutes" in body) data.timeoutMinutes = clampInt(body.timeoutMinutes, 1, 240, 10);
    if ("maxRetries" in body) data.maxRetries = clampInt(body.maxRetries, 0, 10, 1);
    if ("steps" in body) {
      const steps = parseSteps(body.steps);
      if (steps.length === 0) return NextResponse.json({ error: "At least one agent step is required" }, { status: 400 });
      data.steps = JSON.stringify(steps);
    }
    if ("sourceNames" in body) data.sourceNames = JSON.stringify(toStringArray(body.sourceNames));

    // nextRunAt maintenance: SCHEDULE workflows always need a due time; MANUAL clears it
    const effectiveTrigger = (data.trigger as string | undefined) ?? existing.trigger;
    const effectiveInterval = (data.intervalMinutes as number | null | undefined) ?? existing.intervalMinutes;
    if (effectiveTrigger === "SCHEDULE") {
      if (existing.nextRunAt === null || intervalChanged || triggerChanged) {
        const interval = effectiveInterval ?? 60;
        data.nextRunAt = new Date(Date.now() + interval * 60000);
      }
    } else {
      data.nextRunAt = null;
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "No supported fields to update" }, { status: 400 });
    }

    const updated = await db.workflow.update({
      where: { id },
      data,
      include: { runs: { orderBy: { startedAt: "desc" }, take: 5 } },
    });

    if (data.status && data.status !== existing.status) {
      await db.systemLog.create({
        data: {
          level: "AUDIT", source: "admin", action: "workflow_status",
          message: `Workflow "${updated.name}" status: ${existing.status} -> ${data.status}`,
          meta: JSON.stringify({ id, by: user.name }),
        },
      });
    }
    if (data.nextRunAt) {
      const nextRunIso = updated.nextRunAt ? updated.nextRunAt.toISOString() : new Date().toISOString();
      await db.systemLog.create({
        data: {
          level: "INFO", source: "scheduler", action: "schedule",
          message: `Workflow "${updated.name}" next run scheduled for ${nextRunIso}`,
          meta: JSON.stringify({ id, trigger: effectiveTrigger }),
        },
      });
    }
    await db.systemLog.create({
      data: {
        level: "AUDIT", source: "admin", action: "workflow_edit",
        message: `Workflow "${updated.name}" updated`,
        meta: JSON.stringify({ id, fields: Object.keys(data), by: user.name }),
      },
    });

    return NextResponse.json({ item: updated });
  } catch (e) {
    console.error("PATCH /api/admin/workflows/[id]", e);
    return NextResponse.json({ error: "Failed to update workflow" }, { status: 500 });
  }
}

// DELETE /api/admin/workflows/[id] — cascades run history
export async function DELETE(_req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const existing = await db.workflow.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Workflow not found" }, { status: 404 });

    await db.workflow.delete({ where: { id } }); // WorkflowRun rows cascade via schema

    await db.systemLog.create({
      data: {
        level: "AUDIT", source: "admin", action: "workflow_delete",
        message: `Workflow deleted: ${existing.name}`,
        meta: JSON.stringify({ id, by: user.name }),
      },
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("DELETE /api/admin/workflows/[id]", e);
    return NextResponse.json({ error: "Failed to delete workflow" }, { status: 500 });
  }
}
