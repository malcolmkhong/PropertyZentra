import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";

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
function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
async function audit(action: string, message: string, meta: Record<string, unknown>) {
  await db.systemLog.create({
    data: { level: "AUDIT", source: "admin", action, message, meta: JSON.stringify(meta) },
  });
}

function amenityList(v: unknown): { name: string; distanceKm: number | null; type?: string }[] | null {
  if (v === undefined) return null;
  if (!Array.isArray(v)) return [];
  return v
    .map((item) => {
      const obj = (item ?? {}) as Record<string, unknown>;
      return {
        name: str(obj.name) ?? "",
        distanceKm: num(obj.distanceKm),
        ...(obj.type !== undefined ? { type: str(obj.type) ?? "" } : {}),
      };
    })
    .filter((item) => item.name !== "" || (item.type ?? "") !== "");
}

/** PATCH /api/admin/areas/[id] — partial update. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await params;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });

    const existing = await db.area.findUnique({ where: { id }, select: { id: true } });
    if (!existing) return NextResponse.json({ error: "Area not found" }, { status: 404 });

    const data: Prisma.AreaUpdateInput = {};

    if ("name" in body) {
      const v = str(body.name);
      if (!v) return NextResponse.json({ error: "Name cannot be empty" }, { status: 400 });
      data.name = v;
    }
    if ("slug" in body) {
      const v = str(body.slug);
      if (!v) return NextResponse.json({ error: "Slug cannot be empty" }, { status: 400 });
      const slug = slugify(v);
      if (!slug) return NextResponse.json({ error: "Slug must contain letters or numbers" }, { status: 400 });
      const taken = await db.area.findUnique({ where: { slug } });
      if (taken && taken.id !== id) {
        return NextResponse.json({ error: "A different area already uses this slug" }, { status: 409 });
      }
      data.slug = slug;
    }
    if ("state" in body) {
      const v = str(body.state);
      if (!v) return NextResponse.json({ error: "State cannot be empty" }, { status: 400 });
      data.state = v;
    }
    if ("city" in body) {
      const v = str(body.city);
      if (!v) return NextResponse.json({ error: "City cannot be empty" }, { status: 400 });
      data.city = v;
    }
    if ("description" in body) {
      const v = str(body.description);
      if (!v) return NextResponse.json({ error: "Description cannot be empty" }, { status: 400 });
      data.description = v;
    }
    if ("latitude" in body) {
      const v = num(body.latitude);
      if (v === null) return NextResponse.json({ error: "Latitude must be a number" }, { status: 400 });
      data.latitude = v;
    }
    if ("longitude" in body) {
      const v = num(body.longitude);
      if (v === null) return NextResponse.json({ error: "Longitude must be a number" }, { status: 400 });
      data.longitude = v;
    }
    if ("district" in body) data.district = str(body.district);
    if ("postcode" in body) data.postcode = str(body.postcode);
    if ("image" in body) data.image = str(body.image);
    if ("medianPrice" in body) data.medianPrice = num(body.medianPrice);
    if ("medianPsf" in body) data.medianPsf = num(body.medianPsf);
    if ("avgRentPsf" in body) data.avgRentPsf = num(body.avgRentPsf);
    if ("rentalYield" in body) data.rentalYield = num(body.rentalYield);
    if ("yoyGrowth" in body) data.yoyGrowth = num(body.yoyGrowth);
    if ("volume12m" in body) data.volume12m = int(body.volume12m);

    const transit = amenityList(body.transit);
    if (transit !== null) data.transit = JSON.stringify(transit);
    const education = amenityList(body.education);
    if (education !== null) data.education = JSON.stringify(education);
    const shopping = amenityList(body.shopping);
    if (shopping !== null) data.shopping = JSON.stringify(shopping);
    const healthcare = amenityList(body.healthcare);
    if (healthcare !== null) data.healthcare = JSON.stringify(healthcare);
    const groceries = amenityList(body.groceries);
    if (groceries !== null) data.groceries = JSON.stringify(groceries);
    const parks = amenityList(body.parks);
    if (parks !== null) data.parks = JSON.stringify(parks);

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }

    const updated = await db.area.update({ where: { id }, data });
    await audit("update", `Area updated by ${user.name}`, { id, name: updated.name });
    return NextResponse.json({ item: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update area" },
      { status: 500 }
    );
  }
}

/** DELETE /api/admin/areas/[id] */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await params;

  try {
    const existing = await db.area.findUnique({ where: { id }, select: { id: true, name: true } });
    if (!existing) return NextResponse.json({ error: "Area not found" }, { status: 404 });

    await db.area.delete({ where: { id } });
    await audit("delete", `Area deleted by ${user.name}`, { id, name: existing.name });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete area" },
      { status: 500 }
    );
  }
}
