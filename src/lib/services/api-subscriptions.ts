/**
 * Paid /api/v1 subscriptions — grant / extend / cancel for USER or AGENT accounts
 * (ADMIN accounts never need one). Used by POST /api/admin/api-subscriptions and the
 * AI api_subscription_write tool.
 */
import { ServiceError } from "./service-utils";
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";

/** A refused change; message is safe to show, status is the HTTP status. */
export class ApiSubscriptionError extends ServiceError {
  constructor(message: string, status = 400) { super(message, status, { component: "domain:public-api" }); }
}

export type SubscriptionActor = { id: string; email: string; name: string; via?: "ai_chat" };

export type SubscriptionInput = { action?: string; ownerEmail?: string; months?: unknown; note?: string | null };

/**
 * "grant" (default) upserts: an existing ACTIVE subscription is extended from its current
 * expiry (or now, whichever is later) by 1-60 months (default 12). "cancel" marks it CANCELLED.
 */
export async function changeApiSubscription(input: SubscriptionInput, actor: SubscriptionActor) {
  const ownerEmail = (input.ownerEmail || "").trim().toLowerCase();
  if (!ownerEmail) throw new ApiSubscriptionError("ownerEmail is required.");
  const action = input.action === "cancel" ? "cancel" : "grant";
  const owner = await db.user.findUnique({ where: { email: ownerEmail }, select: { id: true, role: true, name: true } });
  if (!owner) throw new ApiSubscriptionError(`No account found for ${ownerEmail}.`, 404);
  if (owner.role === "ADMIN") throw new ApiSubscriptionError("ADMIN accounts have unrestricted API access and never need a subscription.");
  const note = input.note?.trim() || null;
  const meta = { ownerEmail, ownerId: owner.id, by: actor.name, ...(actor.via ? { via: actor.via } : {}) };

  if (action === "cancel") {
    const existing = await db.apiSubscription.findUnique({ where: { ownerId: owner.id } });
    if (!existing) throw new ApiSubscriptionError("No subscription exists for this account.", 404);
    const subscription = await db.apiSubscription.update({ where: { ownerId: owner.id }, data: { status: "CANCELLED" } });
    await auditLog({ source: "admin", action: "api_subscription_cancel", message: `${actor.email} cancelled the API subscription of ${ownerEmail}`, meta });
    return { action, owner, subscription };
  }

  const months = Math.max(1, Math.min(60, Math.floor(Number(input.months) || 12)));
  const existing = await db.apiSubscription.findUnique({ where: { ownerId: owner.id } });
  const base = existing && existing.status === "ACTIVE" && existing.expiresAt.getTime() > Date.now() ? existing.expiresAt : new Date();
  const expiresAt = new Date(base);
  expiresAt.setMonth(expiresAt.getMonth() + months);
  const subscription = await db.apiSubscription.upsert({
    where: { ownerId: owner.id },
    create: { ownerType: owner.role, ownerId: owner.id, plan: "PRO", status: "ACTIVE", expiresAt, grantedBy: actor.id, note },
    update: { status: "ACTIVE", expiresAt, plan: "PRO", ownerType: owner.role, grantedBy: actor.id, ...(note ? { note } : {}) },
  });
  await auditLog({ source: "admin", action: "api_subscription_grant", message: `${actor.email} granted ${months} month(s) of API access to ${ownerEmail} (expires ${expiresAt.toISOString().slice(0, 10)})`, meta: { ...meta, months, expiresAt: expiresAt.toISOString() } });
  return { action, owner, subscription, months };
}
