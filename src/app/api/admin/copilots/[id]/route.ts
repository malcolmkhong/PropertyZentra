import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";

export const dynamic = "force-dynamic";

const AGENT_STATUSES = ["IDLE", "RUNNING", "PAUSED", "ERROR"];

type RouteContext = { params: Promise<{ id: string }> };

// PATCH /api/admin/ai-agents/[key] — limited to instructions, model, status, costLimitUsd
export async function PATCH(req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const { id: key } = await ctx.params;
    const agent = await db.aiAgent.findUnique({ where: { key } });
    if (!agent) return NextResponse.json({ error: "Agent not found" }, { status: 404 });

    const body = (await req.json()) as Record<string, unknown>;
    const data: Record<string, unknown> = {};

    if ("instructions" in body) {
      data.instructions = body.instructions ? String(body.instructions) : null;
    }
    if ("model" in body) {
      const model = String(body.model ?? "").trim();
      if (!model) return NextResponse.json({ error: "Model cannot be empty" }, { status: 400 });
      data.model = model;
    }
    if ("costLimitUsd" in body) {
      const cost = Number(body.costLimitUsd);
      if (Number.isNaN(cost) || cost < 0) return NextResponse.json({ error: "costLimitUsd must be a non-negative number" }, { status: 400 });
      data.costLimitUsd = Math.min(10000, cost);
    }
    if ("params" in body) {
      // Run parameters (maxItems / topics / topic) stored as JSON on the agent.
      // Validated here so the engine never receives malformed config.
      if (body.params === null || body.params === "") {
        data.params = null;
      } else {
        let parsed: Record<string, unknown>;
        try {
          parsed = typeof body.params === "string" ? (JSON.parse(body.params) as Record<string, unknown>) : (body.params as Record<string, unknown>);
        } catch {
          return NextResponse.json({ error: "params must be valid JSON" }, { status: 400 });
        }
        if (typeof parsed !== "object" || Array.isArray(parsed)) {
          return NextResponse.json({ error: "params must be a JSON object" }, { status: 400 });
        }
        if ("maxItems" in parsed) {
          const mi = Number(parsed.maxItems);
          if (!Number.isInteger(mi) || mi < 1 || mi > 4) {
            return NextResponse.json({ error: "maxItems must be an integer between 1 and 4" }, { status: 400 });
          }
        }
        data.params = JSON.stringify(parsed);
      }
    }

    const nextStatus = AGENT_STATUSES.includes(String(body.status)) ? String(body.status) : null;
    if (nextStatus) data.status = nextStatus;

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "No supported fields to update" }, { status: 400 });
    }

    const updated = await db.aiAgent.update({ where: { key }, data });

    if (nextStatus && nextStatus !== agent.status) {
      await db.systemLog.create({
        data: {
          level: "AUDIT", source: `agent:${key}`, action: "status",
          message: `${agent.name} status changed: ${agent.status} -> ${nextStatus}`,
          meta: JSON.stringify({ key, by: user.name }),
        },
      });
    }
    if ("instructions" in data || "model" in data || "costLimitUsd" in data || "params" in data) {
      const fields = [
        "instructions" in data ? "instructions" : null,
        "model" in data ? "model" : null,
        "costLimitUsd" in data ? "cost limit" : null,
        "params" in data ? "run params" : null,
      ].filter(Boolean) as string[];
      await db.systemLog.create({
        data: {
          level: "AUDIT", source: "admin", action: "agent_config",
          message: `${agent.name} configuration updated (${fields.join(", ")})`,
          meta: JSON.stringify({ key, fields, by: user.name }),
        },
      });
    }

    return NextResponse.json({ item: updated });
  } catch (e) {
    console.error("PATCH /api/admin/ai-agents/[id]", e);
    return NextResponse.json({ error: "Failed to update agent" }, { status: 500 });
  }
}
