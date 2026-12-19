import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import { invalidatePublicCache, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { auditLog } from "@/lib/core/audit";
import { errorMessage } from "@/lib/core/api-client";
import { DEFAULT_MARKET_DATA_SOURCE, MARKET_STAT_SCOPES, intOrNull, isMarketPeriod, numberOrNull, textOrNull } from "@/lib/property/server/listing-fields";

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
      const v = textOrNull(body.period);
      if (!v || !isMarketPeriod(v)) {
        return NextResponse.json({ error: "Invalid period — expected YYYY-MM (e.g. 2025-06)" }, { status: 400 });
      }
      data.period = v;
    }
    if ("scope" in body) {
      const v = textOrNull(body.scope);
      if (!v || !(MARKET_STAT_SCOPES as readonly string[]).includes(v)) return NextResponse.json({ error: "Invalid scope" }, { status: 400 });
      data.scope = v;
    }
    if ("scopeValue" in body) {
      const v = textOrNull(body.scopeValue);
      if (!v) return NextResponse.json({ error: "Scope value cannot be empty" }, { status: 400 });
      data.scopeValue = v;
    }
    if ("medianPrice" in body) {
      const v = numberOrNull(body.medianPrice);
      if (v === null || v < 0) return NextResponse.json({ error: "Median price must be a non-negative number" }, { status: 400 });
      data.medianPrice = v;
    }
    if ("medianPsf" in body) {
      const v = numberOrNull(body.medianPsf);
      if (v === null || v < 0) return NextResponse.json({ error: "Median psf must be a non-negative number" }, { status: 400 });
      data.medianPsf = v;
    }
    if ("volume" in body) {
      const v = intOrNull(body.volume);
      if (v === null || v < 0) return NextResponse.json({ error: "Volume must be a non-negative integer" }, { status: 400 });
      data.volume = v;
    }
    if ("yoyChange" in body) data.yoyChange = numberOrNull(body.yoyChange);
    if ("source" in body) data.source = textOrNull(body.source) ?? DEFAULT_MARKET_DATA_SOURCE;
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
    await auditLog({ source: "admin", action: "update", message: `Market data updated by ${user.name}`, meta: { id, period: updated.period, scope: updated.scope, scopeValue: updated.scopeValue } });
    invalidatePublicCache(PUBLIC_CACHE_TAGS.market, PUBLIC_CACHE_TAGS.areas, PUBLIC_CACHE_TAGS.content);
    return NextResponse.json({ item: updated });
  } catch (err) {
    return NextResponse.json(
      { error: errorMessage(err, "Failed to update market data") },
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
    await auditLog({ source: "admin", action: "delete", message: `Market data deleted by ${user.name}`, meta: { id, period: existing.period, scope: existing.scope, scopeValue: existing.scopeValue } });
    invalidatePublicCache(PUBLIC_CACHE_TAGS.market, PUBLIC_CACHE_TAGS.areas, PUBLIC_CACHE_TAGS.content);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: errorMessage(err, "Failed to delete market data") },
      { status: 500 }
    );
  }
}
