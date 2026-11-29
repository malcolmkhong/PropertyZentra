import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";

export const dynamic = "force-dynamic";

const TYPES = ["GOVERNMENT", "PORTAL", "BANK", "NEWS"];
const METHODS = ["RSS", "API", "CRAWL", "MANUAL"];
const ACCESS_LEVELS = ["PUBLIC", "LICENSED", "RESTRICTED"];
const STATUSES = ["ACTIVE", "INACTIVE", "BLOCKED"];

/**
 * Source names may contain "/" (e.g. "NAPIC / JPPH"). Clients double-encode the name in the
 * path and also send ?name= — resolve the identifier tolerantly whichever way it arrives.
 */
function resolveName(raw: string | null, queryName: string | null): string {
  if (queryName) return queryName;
  let s = raw ?? "";
  for (let i = 0; i < 2 && s.includes("%"); i += 1) {
    try { s = decodeURIComponent(s); } catch { break; }
  }
  return s;
}

type RouteContext = { params: Promise<{ id: string }> };

// PATCH /api/admin/sources/[id] — fields, status toggle, "Check now" (lastCheckedAt)
export async function PATCH(req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const name = resolveName(id, req.nextUrl.searchParams.get("name"));
    const existing = await db.researchSource.findUnique({ where: { name } });
    if (!existing) return NextResponse.json({ error: "Source not found" }, { status: 404 });

    const body = (await req.json()) as Record<string, unknown>;
    const data: Record<string, unknown> = {};

    let renamed = false;
    if (typeof body.name === "string" && body.name.trim() && body.name.trim() !== existing.name) {
      const clash = await db.researchSource.findUnique({ where: { name: body.name.trim() } });
      if (clash) return NextResponse.json({ error: "A source with this name already exists" }, { status: 400 });
      data.name = body.name.trim();
      renamed = true;
    }
    if (typeof body.url === "string" && body.url.trim()) {
      const url = body.url.trim();
      if (!url.startsWith("https://")) return NextResponse.json({ error: "URL must be a secure https URL" }, { status: 400 });
      data.url = url;
    }
    if (TYPES.includes(String(body.type))) data.type = String(body.type);
    if (METHODS.includes(String(body.method))) data.method = String(body.method);
    if (ACCESS_LEVELS.includes(String(body.accessLevel))) data.accessLevel = String(body.accessLevel);
    if (STATUSES.includes(String(body.status))) data.status = String(body.status);
    if ("notes" in body) data.notes = body.notes ? String(body.notes).trim() || null : null;
    if ("reliability" in body) {
      const rel = Number(body.reliability);
      if (!Number.isNaN(rel)) data.reliability = Math.min(100, Math.max(0, rel));
    }

    // "Check now": mark the source as checked and record reachability
    const checkedNow = "lastCheckedAt" in body;
    if (checkedNow) data.lastCheckedAt = new Date();

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "No supported fields to update" }, { status: 400 });
    }

    const updated = await db.researchSource.update({ where: { name }, data });

    if (checkedNow) {
      await db.systemLog.create({
        data: {
          level: "INFO", source: "admin", action: "source_check",
          message: `Source checked: ${updated.name} — reachable`,
          meta: JSON.stringify({ name: updated.name, by: user.name }),
        },
      });
    }
    if (renamed) {
      await db.systemLog.create({
        data: {
          level: "AUDIT", source: "admin", action: "source_rename",
          message: `Research source renamed: ${existing.name} -> ${updated.name}`,
          meta: JSON.stringify({ from: existing.name, to: updated.name, by: user.name }),
        },
      });
    }
    if (data.status && data.status !== existing.status) {
      await db.systemLog.create({
        data: {
          level: "AUDIT", source: "admin", action: "source_status",
          message: `Research source "${updated.name}" status: ${existing.status} -> ${data.status}`,
          meta: JSON.stringify({ name: updated.name, by: user.name }),
        },
      });
    }
    if (Object.keys(data).some((k) => !["lastCheckedAt", "status", "name"].includes(k))) {
      await db.systemLog.create({
        data: {
          level: "AUDIT", source: "admin", action: "source_edit",
          message: `Research source "${updated.name}" configuration updated`,
          meta: JSON.stringify({ name: updated.name, fields: Object.keys(data), by: user.name }),
        },
      });
    }

    return NextResponse.json({ item: updated });
  } catch (e) {
    console.error("PATCH /api/admin/sources/[id]", e);
    return NextResponse.json({ error: "Failed to update source" }, { status: 500 });
  }
}

// DELETE /api/admin/sources/[id]
export async function DELETE(req: NextRequest, ctx: RouteContext) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const { id } = await ctx.params;
    const name = resolveName(id, req.nextUrl.searchParams.get("name"));
    const existing = await db.researchSource.findUnique({ where: { name } });
    if (!existing) return NextResponse.json({ error: "Source not found" }, { status: 404 });

    await db.researchSource.delete({ where: { name } });

    await db.systemLog.create({
      data: {
        level: "AUDIT", source: "admin", action: "source_delete",
        message: `Research source deleted: ${existing.name}`,
        meta: JSON.stringify({ name: existing.name, by: user.name }),
      },
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("DELETE /api/admin/sources/[id]", e);
    return NextResponse.json({ error: "Failed to delete source" }, { status: 500 });
  }
}
