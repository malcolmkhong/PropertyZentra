import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";
import { notifyUser } from "@/lib/notify";

const ALLOWED_LISTING_TYPE = ["SALE", "RENT"];
const ALLOWED_PROPERTY_TYPES = [
  "CONDOMINIUM",
  "SERVICED_RESIDENCE",
  "APARTMENT",
  "TERRACE",
  "SEMI_DETACHED",
  "BUNGALOW",
  "TOWNHOUSE",
];
const ALLOWED_TENURE = ["FREEHOLD", "LEASEHOLD", "MALAY_RESERVED"];
const ALLOWED_STATUS = ["ACTIVE", "PENDING", "SOLD", "RENTED", "INACTIVE", "REJECTED"];
const ALLOWED_VERIFICATION = ["VERIFIED", "AGENT_SUBMITTED", "UNVERIFIED"];

const PROPERTY_INCLUDE = {
  area: { select: { name: true, slug: true } },
  project: { select: { name: true, slug: true } },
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

/** PATCH /api/admin/properties/[id] — partial update + moderation. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await params;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });

    const existing = await db.property.findUnique({
      where: { id },
      select: { id: true, status: true, agentId: true, title: true, verification: true },
    });
    if (!existing) return NextResponse.json({ error: "Property not found" }, { status: 404 });

    const data: Prisma.PropertyUpdateInput = {};

    if ("title" in body) {
      const v = str(body.title);
      if (!v) return NextResponse.json({ error: "Title cannot be empty" }, { status: 400 });
      data.title = v;
    }
    if ("description" in body) {
      const v = str(body.description);
      if (!v) return NextResponse.json({ error: "Description cannot be empty" }, { status: 400 });
      data.description = v;
    }
    if ("address" in body) {
      const v = str(body.address);
      if (!v) return NextResponse.json({ error: "Address cannot be empty" }, { status: 400 });
      data.address = v;
    }
    if ("listingType" in body) {
      const v = str(body.listingType);
      if (!v || !ALLOWED_LISTING_TYPE.includes(v)) return NextResponse.json({ error: "Invalid listing type" }, { status: 400 });
      data.listingType = v;
    }
    if ("propertyType" in body) {
      const v = str(body.propertyType);
      if (!v || !ALLOWED_PROPERTY_TYPES.includes(v)) return NextResponse.json({ error: "Invalid property type" }, { status: 400 });
      data.propertyType = v;
    }
    if ("tenure" in body) {
      const v = str(body.tenure);
      if (!v || !ALLOWED_TENURE.includes(v)) return NextResponse.json({ error: "Invalid tenure" }, { status: 400 });
      data.tenure = v;
    }
    if ("status" in body) {
      const v = str(body.status);
      if (!v || !ALLOWED_STATUS.includes(v)) return NextResponse.json({ error: "Invalid status" }, { status: 400 });
      // Moderation rules: rejecting requires a reason; approving an agent
      // submission marks it VERIFIED (admin reviewed the content).
      if (v === "REJECTED" && !str(body.reviewNote)) {
        return NextResponse.json({ error: "A review note (rejection reason) is required." }, { status: 400 });
      }
      data.status = v;
      if (v === "ACTIVE" && existing.verification === "AGENT_SUBMITTED") {
        data.verification = "VERIFIED";
      }
    }
    if ("reviewNote" in body) {
      data.reviewNote = str(body.reviewNote);
    }
    if ("verification" in body) {
      const v = str(body.verification);
      if (!v || !ALLOWED_VERIFICATION.includes(v)) return NextResponse.json({ error: "Invalid verification value" }, { status: 400 });
      data.verification = v;
    }
    if ("price" in body) {
      const v = num(body.price);
      if (v === null || v < 0) return NextResponse.json({ error: "Price must be a non-negative number" }, { status: 400 });
      data.price = v;
    }
    if ("originalPrice" in body) data.originalPrice = num(body.originalPrice);
    if ("bedrooms" in body) {
      const v = int(body.bedrooms);
      if (v === null || v < 0) return NextResponse.json({ error: "Bedrooms must be a non-negative integer" }, { status: 400 });
      data.bedrooms = v;
    }
    if ("bathrooms" in body) {
      const v = int(body.bathrooms);
      if (v === null || v < 0) return NextResponse.json({ error: "Bathrooms must be a non-negative integer" }, { status: 400 });
      data.bathrooms = v;
    }
    if ("carParks" in body) {
      const v = int(body.carParks);
      if (v === null || v < 0) return NextResponse.json({ error: "Car parks must be a non-negative integer" }, { status: 400 });
      data.carParks = v;
    }
    if ("builtUp" in body) {
      const v = num(body.builtUp);
      if (v === null || v <= 0) return NextResponse.json({ error: "Built-up size must be positive" }, { status: 400 });
      data.builtUp = v;
    }
    if ("landArea" in body) data.landArea = num(body.landArea);
    if ("floor" in body) data.floor = int(body.floor);
    if ("totalFloors" in body) data.totalFloors = int(body.totalFloors);
    if ("furnish" in body) data.furnish = str(body.furnish);
    if ("condition" in body) data.condition = str(body.condition);
    if ("occupancy" in body) data.occupancy = str(body.occupancy);
    if ("facing" in body) data.facing = str(body.facing);
    if ("maintenanceFee" in body) data.maintenanceFee = num(body.maintenanceFee);
    if ("postcode" in body) data.postcode = str(body.postcode);
    if ("city" in body) data.city = str(body.city);
    if ("state" in body) data.state = str(body.state);
    if ("latitude" in body) data.latitude = num(body.latitude);
    if ("longitude" in body) data.longitude = num(body.longitude);
    if ("featured" in body) data.featured = Boolean(body.featured);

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
    if ("projectId" in body) {
      const v = str(body.projectId);
      if (v) {
        if (!(await db.project.findUnique({ where: { id: v } }))) {
          return NextResponse.json({ error: "Project not found" }, { status: 400 });
        }
        data.project = { connect: { id: v } };
      } else {
        data.project = { disconnect: true };
      }
    }
    if ("agentId" in body) {
      const v = str(body.agentId);
      if (v) {
        if (!(await db.user.findUnique({ where: { id: v } }))) {
          return NextResponse.json({ error: "Agent not found" }, { status: 400 });
        }
        data.agent = { connect: { id: v } };
      } else {
        data.agent = { disconnect: true };
      }
    }
    if ("images" in body) {
      const list = Array.isArray(body.images) ? body.images.map((s) => String(s).trim()).filter(Boolean) : [];
      data.images = JSON.stringify(list);
    }
    if ("facilities" in body) {
      const list = Array.isArray(body.facilities) ? body.facilities.map((s) => String(s).trim()).filter(Boolean) : [];
      data.facilities = JSON.stringify(list);
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }

    const updated = await db.property.update({ where: { id }, data, include: PROPERTY_INCLUDE });

    // Moderation notifications: agent is told about approval / rejection /
    // takedown of their listing so the workflow stays closed-loop.
    if (data.status && data.status !== existing.status && existing.agentId) {
      const s = data.status as string;
      if (s === "ACTIVE") {
        await notifyUser(existing.agentId, {
          type: "LISTING",
          title: "Listing approved",
          body: `"${existing.title}" is now live on the platform.`,
          link: `/agent/listings`,
        });
      } else if (s === "REJECTED") {
        await notifyUser(existing.agentId, {
          type: "LISTING",
          title: "Listing rejected",
          body: `"${existing.title}" was not approved. ${String(data.reviewNote ?? "")}`.trim(),
          link: `/agent/listings`,
        });
      } else if (s === "INACTIVE") {
        await notifyUser(existing.agentId, {
          type: "LISTING",
          title: "Listing deactivated",
          body: `"${existing.title}" was deactivated by an administrator.`,
          link: `/agent/listings`,
        });
      }
    }

    await audit("update", `Property updated by ${user.name}`, { id, title: updated.title, status: updated.status });
    return NextResponse.json({ item: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update property" },
      { status: 500 }
    );
  }
}

/** DELETE /api/admin/properties/[id] — blocked when users have saved the listing. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await params;

  try {
    const existing = await db.property.findUnique({ where: { id }, select: { id: true, title: true } });
    if (!existing) return NextResponse.json({ error: "Property not found" }, { status: 404 });

    const savedCount = await db.savedProperty.count({ where: { propertyId: id } });
    if (savedCount > 0) {
      return NextResponse.json({ error: "Has saved-by users; set inactive instead" }, { status: 409 });
    }

    await db.property.delete({ where: { id } });
    await audit("delete", `Property deleted by ${user.name}`, { id, title: existing.title });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete property" },
      { status: 500 }
    );
  }
}
