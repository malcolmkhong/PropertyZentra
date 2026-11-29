import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";

const ALLOWED_SCOPES = ["NATIONAL", "STATE", "AREA", "TYPE"];

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : parseFloat(String(v));
  return Number.isFinite(n) ? n : null;
}
function int(v: unknown): number | null {
  const n = num(v);
  return n === null ? null : Math.round(n);
}
function str(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}
function isValidPeriod(period: string): boolean {
  return /^\d{4}-\d{2}$/.test(period);
}
async function audit(action: string, message: string, meta: Record<string, unknown>) {
  await db.systemLog.create({
    data: { level: "AUDIT", source: "admin", action, message, meta: JSON.stringify(meta) },
  });
}

/** PATCH /api/admin/market-data/[id] — partial update. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await params;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });

    const existing = await db.marketStatistic.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Market data point not found" }, { status: 404 });

    const data: Prisma.MarketStatisticUpdateInput = {};

    if ("period" in body) {
      const v = str(body.period);
      if (!v || !isValidPeriod(v)) {
        return NextResponse.json({ error: "Invalid period — expected YYYY-MM (e.g. 2025-06)" }, { status: 400 });
      }
      data.period = v;
    }
    if ("scope" in body) {
      const v = str(body.scope);
      if (!v || !ALLOWED_SCOPES.includes(v)) return NextResponse.json({ error: "Invalid scope" }, { status: 400 });
      data.scope = v;
    }
    if ("scopeValue" in body) {
      const v = str(body.scopeValue);
      if (!v) return NextResponse.json({ error: "Scope value cannot be empty" }, { status: 400 });
      data.scopeValue = v;
    }
    if ("medianPrice" in body) {
      const v = num(body.medianPrice);
      if (v === null || v < 0) return NextResponse.json({ error: "Median price must be a non-negative number" }, { status: 400 });
      data.medianPrice = v;
    }
    if ("medianPsf" in body) {
      const v = num(body.medianPsf);
      if (v === null || v < 0) return NextResponse.json({ error: "Median psf must be a non-negative number" }, { status: 400 });
      data.medianPsf = v;
    }
    if ("volume" in body) {
      const v = int(body.volume);
      if (v === null || v < 0) return NextResponse.json({ error: "Volume must be a non-negative integer" }, { status: 400 });
      data.volume = v;
    }
    if ("yoyChange" in body) data.yoyChange = num(body.yoyChange);
    if ("source" in body) data.source = str(body.source) ?? "NAPIC (sample)";
    if ("verified" in body) data.verified = Boolean(body.verified);

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }

    // Guard the compound unique key when period/scope/scopeValue changed
    const nextPeriod = typeof data.period === "string" ? data.period : existing.period;
    const nextScope = typeof data.scope === "string" ? data.scope : existing.scope;
    const nextScopeValue = typeof data.scopeValue === "string" ? data.scopeValue : existing.scopeValue;
    if (nextPeriod !== existing.period || nextScope !== existing.scope || nextScopeValue !== existing.scopeValue) {
      const clash = await db.marketStatistic.findUnique({
        where: { period_scope_scopeValue: { period: nextPeriod, scope: nextScope, scopeValue: nextScopeValue } },
        select: { id: true },
      });
      if (clash && clash.id !== id) {
        return NextResponse.json({ error: "A record for this period, scope and scope value already exists" }, { status: 409 });
      }
    }

    const updated = await db.marketStatistic.update({ where: { id }, data });
    await audit("update", `Market data updated by ${user.name}`, {
      id,
      period: updated.period,
      scope: updated.scope,
      scopeValue: updated.scopeValue,
    });
    return NextResponse.json({ item: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update market data" },
      { status: 500 }
    );
  }
}

/** DELETE /api/admin/market-data/[id] */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await params;

  try {
    const existing = await db.marketStatistic.findUnique({
      where: { id },
      select: { id: true, period: true, scope: true, scopeValue: true },
    });
    if (!existing) return NextResponse.json({ error: "Market data point not found" }, { status: 404 });

    await db.marketStatistic.delete({ where: { id } });
    await audit("delete", `Market data deleted by ${user.name}`, {
      id,
      period: existing.period,
      scope: existing.scope,
      scopeValue: existing.scopeValue,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete market data" },
      { status: 500 }
    );
  }
}
