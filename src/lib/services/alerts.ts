/**
 * Own price alerts and saved-search email alerts — the create / update rules of
 * /api/alerts and PATCH /api/saved-searches, also used by the AI alert_write tool.
 * Ownership: every call is scoped to the given userId (404 when not owned).
 * Deletes stay in the routes (human-only for the AI).
 */
import { ServiceError } from "./service-utils";
import { db } from "@/lib/core/db";
import { formatRM } from "@/lib/core/format";

/** A refused change; message is safe to show, status is the HTTP status. */
export class AlertError extends ServiceError {
  constructor(message: string, status = 400) { super(message, status, { component: "domain:alerts" }); }
}

export const ALERT_CONDITIONS = ["BELOW", "ABOVE"];

const ALERT_INCLUDE = {
  property: { select: { slug: true, title: true, price: true } },
  area: { select: { name: true, slug: true } },
} as const;

function targetPriceOf(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0 || n > 100_000_000) throw new AlertError("Enter a valid target price above RM 0.");
  return n;
}

export function listPriceAlerts(userId: string) {
  return db.priceAlert.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, include: ALERT_INCLUDE });
}

/** "Mont Kiara below RM 700,000" — an alert as the account page describes it. */
export function alertText(alert: { condition: string; targetPrice: number; property?: { title: string } | null; area?: { name: string } | null }): string {
  return `${alert.property?.title ?? alert.area?.name ?? "—"} ${alert.condition === "ABOVE" ? "above" : "below"} ${formatRM(alert.targetPrice)}`;
}

/**
 * POST /api/alerts rules, checked without writing (the AI preflight uses it too):
 * body { propertyId | propertySlug | areaId } (exactly one), targetPrice > 0 (<= 100m), condition
 * BELOW | ABOVE (default BELOW); an identical ACTIVE alert (same listing / area, condition and price)
 * is refused (409). `others` = the user's other active alerts on the same listing / area (a warning).
 */
export async function checkPriceAlert(userId: string, body: Record<string, unknown>) {
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const propertyId = text(body.propertyId);
  const propertySlug = text(body.propertySlug);
  const areaId = text(body.areaId);
  const targets = [propertyId, propertySlug, areaId].filter(Boolean);
  if (targets.length === 0) throw new AlertError("Choose a listing or an area to watch.");
  if (targets.length > 1) throw new AlertError("Watch either a listing or an area — not both.");
  const targetPrice = targetPriceOf(body.targetPrice);
  const condition = typeof body.condition === "string" ? body.condition : "BELOW";
  if (!ALERT_CONDITIONS.includes(condition)) throw new AlertError("Condition must be BELOW or ABOVE.");

  let property: { id: string; title: string } | null = null;
  let area: { id: string; name: string } | null = null;
  if (propertyId || propertySlug) {
    property = await db.property.findUnique({ where: propertyId ? { id: propertyId } : { slug: propertySlug }, select: { id: true, title: true } });
    if (!property) throw new AlertError("No listing found with that slug. Check the URL of the listing page and try again.", 404);
  } else {
    area = await db.area.findUnique({ where: { id: areaId }, select: { id: true, name: true } });
    if (!area) throw new AlertError("Area not found.", 404);
  }
  const sameTarget = await db.priceAlert.findMany({
    where: { userId, active: true, ...(property ? { propertyId: property.id } : { areaId: area?.id }) },
    select: { condition: true, targetPrice: true },
  });
  const described = { condition, targetPrice, property, area };
  if (sameTarget.some((a) => a.condition === condition && a.targetPrice === targetPrice)) {
    throw new AlertError(`You already have this alert, and it is active: ${alertText(described)}. Nothing new was created.`, 409);
  }
  const others = sameTarget.map((a) => alertText({ ...a, property, area }));
  return { propertyId: property?.id ?? null, areaId: area?.id ?? null, targetPrice, condition, label: alertText(described), others };
}

/** POST /api/alerts: the checks of checkPriceAlert, then the alert is stored (active). */
export async function createPriceAlert(userId: string, body: Record<string, unknown>) {
  const { propertyId, areaId, targetPrice, condition } = await checkPriceAlert(userId, body);
  return db.priceAlert.create({
    data: { userId, propertyId, areaId, targetPrice, condition, active: true },
    include: ALERT_INCLUDE,
  });
}

/** body: { id, active?, targetPrice? } — own alerts only. */
export async function updatePriceAlert(userId: string, body: Record<string, unknown>) {
  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id) throw new AlertError("id is required.");
  if (body.active === undefined && body.targetPrice === undefined) throw new AlertError("Nothing to update — pass active and/or targetPrice.");
  if (body.active !== undefined && typeof body.active !== "boolean") throw new AlertError("active must be true or false.");
  const targetPrice = body.targetPrice !== undefined ? targetPriceOf(body.targetPrice) : undefined;
  const existing = await db.priceAlert.findFirst({ where: { id, userId }, select: { id: true } });
  if (!existing) throw new AlertError("Alert not found.", 404);
  return db.priceAlert.update({
    where: { id },
    data: { ...(body.active !== undefined ? { active: body.active as boolean } : {}), ...(targetPrice !== undefined ? { targetPrice } : {}) },
    include: ALERT_INCLUDE,
  });
}

/** body: { id, alertsEnabled } — own saved searches only. */
export async function setSavedSearchAlerts(userId: string, body: Record<string, unknown>) {
  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id) throw new AlertError("id is required.");
  if (typeof body.alertsEnabled !== "boolean") throw new AlertError("alertsEnabled must be true or false.");
  const existing = await db.savedSearch.findFirst({ where: { id, userId }, select: { id: true } });
  if (!existing) throw new AlertError("Saved search not found.", 404);
  return db.savedSearch.update({ where: { id }, data: { alertsEnabled: body.alertsEnabled } });
}
