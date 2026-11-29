import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";

const ALLOWED_TYPES = ["CONDOMINIUM", "APARTMENT", "SERVICED_RESIDENCE", "TOWNHOUSE"];
const ALLOWED_TENURE = ["FREEHOLD", "LEASEHOLD", "MALAY_RESERVED"];
const ALLOWED_STATUS = ["ACTIVE", "PENDING", "INACTIVE"];

const PROJECT_INCLUDE = {
  area: { select: { name: true, slug: true } },
} as const;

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
async function audit(action: string, message: string, meta: Record<string, unknown>) {
  await db.systemLog.create({
    data: { level: "AUDIT", source: "admin", action, message, meta: JSON.stringify(meta) },
  });
}

/** PATCH /api/admin/projects/[id] — partial update. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await params;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });

    const existing = await db.project.findUnique({ where: { id }, select: { id: true } });
    if (!existing) return NextResponse.json({ error: "Project not found" }, { status: 404 });

    const data: Prisma.ProjectUpdateInput = {};

    if ("name" in body) {
      const v = str(body.name);
      if (!v) return NextResponse.json({ error: "Name cannot be empty" }, { status: 400 });
      data.name = v;
    }
    if ("developer" in body) {
      const v = str(body.developer);
      if (!v) return NextResponse.json({ error: "Developer cannot be empty" }, { status: 400 });
      data.developer = v;
    }
    if ("description" in body) {
      const v = str(body.description);
      if (!v) return NextResponse.json({ error: "Description cannot be empty" }, { status: 400 });
      data.description = v;
    }
    if ("type" in body) {
      const v = str(body.type);
      if (!v || !ALLOWED_TYPES.includes(v)) return NextResponse.json({ error: "Invalid project type" }, { status: 400 });
      data.type = v;
    }
    if ("tenure" in body) {
      const v = str(body.tenure);
      if (!v || !ALLOWED_TENURE.includes(v)) return NextResponse.json({ error: "Invalid tenure" }, { status: 400 });
      data.tenure = v;
    }
    if ("status" in body) {
      const v = str(body.status);
      if (!v || !ALLOWED_STATUS.includes(v)) return NextResponse.json({ error: "Invalid status" }, { status: 400 });
      data.status = v;
    }
    if ("address" in body) data.address = str(body.address);
    if ("completionYear" in body) data.completionYear = int(body.completionYear);
    if ("totalUnits" in body) data.totalUnits = int(body.totalUnits);
    if ("blocks" in body) data.blocks = int(body.blocks);
    if ("floors" in body) data.floors = int(body.floors);
    if ("maintenanceFee" in body) data.maintenanceFee = num(body.maintenanceFee);
    if ("latitude" in body) data.latitude = num(body.latitude);
    if ("longitude" in body) data.longitude = num(body.longitude);
    if ("medianPsf" in body) data.medianPsf = num(body.medianPsf);
    if ("priceFrom" in body) data.priceFrom = num(body.priceFrom);
    if ("image" in body) data.image = str(body.image);
    if ("verified" in body) data.verified = Boolean(body.verified);
    if ("areaId" in body) {
      const v = str(body.areaId);
      if (v) {
        if (!(await db.area.findUnique({ where: { id: v } }))) {
          return NextResponse.json({ error: "Area not found" }, { status: 400 });
        }
        data.area = { connect: { id: v } };
      } else {
        data.area = { disconnect: true };
      }
    }
    if ("facilities" in body) {
      const list = Array.isArray(body.facilities) ? body.facilities.map((s) => String(s).trim()).filter(Boolean) : [];
      data.facilities = JSON.stringify(list);
    }
    if ("images" in body) {
      const list = Array.isArray(body.images) ? body.images.map((s) => String(s).trim()).filter(Boolean) : [];
      data.images = JSON.stringify(list);
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }

    const updated = await db.project.update({ where: { id }, data, include: PROJECT_INCLUDE });
    await audit("update", `Project updated by ${user.name}`, { id, name: updated.name });
    return NextResponse.json({ item: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update project" },
      { status: 500 }
    );
  }
}

/** DELETE /api/admin/projects/[id] */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await params;

  try {
    const existing = await db.project.findUnique({ where: { id }, select: { id: true, name: true } });
    if (!existing) return NextResponse.json({ error: "Project not found" }, { status: 404 });

    await db.project.delete({ where: { id } });
    await audit("delete", `Project deleted by ${user.name}`, { id, name: existing.name });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete project" },
      { status: 500 }
    );
  }
}
