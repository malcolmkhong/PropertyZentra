/**
 * Agent lifecycle — the single place for agent application decisions and for
 * keeping `role` and `agentStatus` consistent. Used by the admin agents and
 * users routes and by the AI assistant's people tools.
 *
 *   PENDING   → approve → APPROVED   (role AGENT)
 *   PENDING   → reject  → REJECTED   (role USER)
 *   REJECTED  → approve → APPROVED   (admin override, "Approve now")
 *   APPROVED  → suspend → SUSPENDED  (listings set INACTIVE, portal access revoked)
 *   SUSPENDED → reinstate → APPROVED (listings stay INACTIVE)
 */
/**
 * [INPUT]: depends on Prisma User/Property, auditLog, notifyUser, isLicenseVerificationActive and agency membership sync/detach helpers
 * [OUTPUT]: exports agent lifecycle decisions, applyAsAgent, setUserRole, and lifecycle error types; approval/reinstatement syncs agency membership and suspension/role removal detaches it
 * [POS]: agent lifecycle and application boundary shared by admin routes, account AI tools, and verification gate
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { ServiceError } from "./service-utils";
import { db } from "@/lib/core/db";
import { isLicenseVerificationActive } from "@/lib/auth/permissions";
import { notifyUser } from "@/lib/notifications/notify";
import { auditLog } from "@/lib/core/audit";
import { invalidatePublicCache, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { detachAgencyMembership, syncAgencyMembershipForApprovedAgent } from "@/features/memory/agency";

export type AgentAction = "approve" | "reject" | "suspend" | "reinstate";
export type AgentRole = "USER" | "AGENT" | "ADMIN";

/** Who made the decision — recorded in the audit row. */
export type LifecycleActor = { id: string; name: string; via?: "ai_chat" };

/** A refused transition; message is safe to show to the admin. */
export class AgentLifecycleError extends ServiceError {
  constructor(message: string, status = 400) { super(message, status, { component: "domain:agents" }); }
}

const TRANSITIONS: Record<AgentAction, { from: string[]; to: string; refusal: string }> = {
  approve: { from: ["PENDING", "REJECTED"], to: "APPROVED", refusal: "There is no pending application to approve — use reinstate for a suspended agent" },
  reject: { from: ["PENDING"], to: "REJECTED", refusal: "Only pending applications can be rejected" },
  suspend: { from: ["APPROVED"], to: "SUSPENDED", refusal: "Only approved agents can be suspended" },
  reinstate: { from: ["SUSPENDED"], to: "APPROVED", refusal: "Only suspended agents can be reinstated" },
};

const AUDIT_ACTION: Record<AgentAction, string> = {
  approve: "agent_approve",
  reject: "agent_reject",
  suspend: "agent_suspend",
  reinstate: "agent_reinstate",
};

export function isAgentAction(v: unknown): v is AgentAction {
  return typeof v === "string" && v in TRANSITIONS;
}

function auditMeta(actor: LifecycleActor, meta: Record<string, unknown>): Record<string, unknown> {
  return { ...meta, adminId: actor.id, by: actor.name, ...(actor.via ? { via: actor.via } : {}) };
}

/** Apply one lifecycle decision. Throws AgentLifecycleError when the transition is not allowed. */
export async function decideAgent(
  userId: string,
  action: AgentAction,
  actor: LifecycleActor,
  note: string | null = null,
): Promise<{ agentStatus: string; listingsDeactivated: number; name: string; email: string }> {
  const target = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true, name: true, email: true, role: true, agentStatus: true,
      licenseVerificationStatus: true, licenseVerificationExpiresAt: true,
    },
  });
  if (!target) throw new AgentLifecycleError("Agent not found", 404);
  if (target.role === "ADMIN") throw new AgentLifecycleError("Administrators are not managed through the agent lifecycle");
  const rule = TRANSITIONS[action];
  if (!rule.from.includes(target.agentStatus)) throw new AgentLifecycleError(`${rule.refusal} (agent status: ${target.agentStatus})`);
  if ((action === "approve" || action === "reinstate") && !isLicenseVerificationActive(target)) {
    throw new AgentLifecycleError("LPEPH verification must be active before approving or reinstating an agent. Ask the agent to verify their registration first.");
  }

  const reviewed = { agentStatus: rule.to, agentReviewedAt: new Date(), agentReviewNote: note };
  let listingsDeactivated = 0;
  if (action === "approve" || action === "reinstate") {
    await db.user.update({ where: { id: userId }, data: { ...reviewed, role: "AGENT" } });
    await syncAgencyMembershipForApprovedAgent(userId);
  } else if (action === "reject") {
    await db.user.update({ where: { id: userId }, data: { ...reviewed, role: "USER" } });
    await detachAgencyMembership(userId);
  } else {
    await db.user.update({ where: { id: userId }, data: reviewed });
    await detachAgencyMembership(userId);
    ({ count: listingsDeactivated } = await db.property.updateMany({ where: { agentId: userId, status: { in: ["ACTIVE", "PENDING"] } }, data: { status: "INACTIVE" } }));
  }

  if (action === "approve") {
    await notifyUser(userId, "Agent account approved", "Congratulations — your agent account is approved. You can now manage listings from the Agent Hub.", "/agent", "ACCOUNT");
  } else if (action === "reject") {
    await notifyUser(userId, "Agent application rejected", note || "Your agent application was not approved. You may submit a new application.", "/account/agent-application", "ACCOUNT");
  } else if (action === "suspend") {
    await notifyUser(userId, "Agent account suspended", note || "Your agent account has been suspended. Your listings are deactivated and portal access is revoked.", undefined, "ACCOUNT");
  } else {
    await notifyUser(userId, "Agent account reinstated", "Your agent account has been reinstated. Your listings remain inactive — reactivate them from My Listings.", "/agent/listings", "ACCOUNT");
  }

  const verb = { approve: "Approved agent account", reject: "Rejected agent application", suspend: "Suspended agent", reinstate: "Reinstated agent" }[action];
  if (listingsDeactivated > 0) invalidatePublicCache(PUBLIC_CACHE_TAGS.properties, PUBLIC_CACHE_TAGS.areas);
  await auditLog({
    source: "admin",
    action: AUDIT_ACTION[action],
    message: `${verb} ${target.email}${action === "suspend" ? " and deactivated listings" : ""}`,
    meta: auditMeta(actor, { userId, from: target.agentStatus, note, ...(action === "suspend" ? { listingsDeactivated } : {}) }),
  });
  return { agentStatus: rule.to, listingsDeactivated, name: target.name, email: target.email };
}

/** A refused application; message is safe to show, status is the HTTP status. */
export class AgentApplicationError extends ServiceError {
  constructor(message: string, status = 400) { super(message, status, { component: "domain:agents" }); }
}

/**
 * Submit an agent application for the applicant's OWN account (POST /api/agent/apply and the
 * AI agent_apply tool). The LPEPH registration must already be verified; phone 6-40, bio optional.
 * Enters the admin queue as PENDING — the role only changes when an admin approves it.
 */
export async function applyAsAgent(
  userId: string,
  body: { agency?: unknown; license?: unknown; phone?: unknown; bio?: unknown },
  via?: "ai_chat",
): Promise<{ agentStatus: "PENDING" }> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true, name: true, email: true, role: true, agentStatus: true, agency: true, license: true,
      licenseVerificationStatus: true, licenseVerificationExpiresAt: true, licenseVerifiedFirm: true,
    },
  });
  if (!user) throw new AgentApplicationError("Account not found.", 404);
  if (user.role === "ADMIN") throw new AgentApplicationError("Administrators do not apply for agent accounts.");
  if (user.role === "AGENT" && user.agentStatus === "APPROVED") throw new AgentApplicationError("Your account is already an approved agent.");
  if (user.agentStatus === "PENDING") throw new AgentApplicationError("Your application is already awaiting review.", 409);
  if (user.agentStatus === "SUSPENDED") throw new AgentApplicationError("This agent account is suspended. Please contact support.", 403);
  if (!isLicenseVerificationActive(user)) throw new AgentApplicationError("Verify your registration with LPEPH before applying.");

  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const agency = text(user.licenseVerifiedFirm) || text(user.agency);
  const license = text(user.license);
  const phone = text(body.phone);
  const bio = text(body.bio);
  if (agency.length < 2 || agency.length > 120) throw new AgentApplicationError("Agency / company name must be 2-120 characters.");
  if (license.length < 3 || license.length > 60) throw new AgentApplicationError("Please provide your REN/REA registration number.");
  if (phone.length < 6 || phone.length > 40) throw new AgentApplicationError("Please provide a valid contact number.");

  await db.user.update({
    where: { id: user.id },
    data: { agentStatus: "PENDING", agentAppliedAt: new Date(), agentReviewNote: null, agency, license, phone, bio: bio || null },
    select: { id: true },
  });
  await auditLog({ source: "auth", action: "agent_application", message: `Agent application submitted by ${user.email}`, meta: { userId: user.id, agency, license, ...(via ? { via } : {}) } });
  // Notify admins for review (they see the queue, but a nudge helps)
  const admins = await db.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
  await Promise.all(admins.map((a) => notifyUser(a.id, "New agent application", `${user.name} (${agency}) applied for an agent account.`, "/admin/agents", "ACCOUNT")));
  return { agentStatus: "PENDING" };
}

/**
 * Change a user's role and keep agentStatus consistent with it.
 *  → AGENT: allowed for NONE (direct onboarding by an admin) and PENDING (counts as approval);
 *           a REJECTED applicant must be approved through the agent lifecycle instead.
 *  AGENT → USER: agentStatus NONE and their active listings set INACTIVE.
 *  AGENT → ADMIN: agentStatus NONE, listings untouched.
 * The caller enforces self-change and last-admin guards.
 */
export async function setUserRole(userId: string, role: AgentRole, actor: LifecycleActor, reason?: string | null): Promise<{ changed: boolean; agentStatus: string; listingsDeactivated: number }> {
  const target = await db.user.findUnique({ where: { id: userId }, select: { id: true, email: true, role: true, agentStatus: true } });
  if (!target) throw new AgentLifecycleError("User not found", 404);
  if (target.role === role) return { changed: false, agentStatus: target.agentStatus, listingsDeactivated: 0 };

  let agentStatus = target.agentStatus;
  let listingsDeactivated = 0;
  if (role === "AGENT") {
    if (target.agentStatus === "REJECTED") throw new AgentLifecycleError("This applicant was rejected — approve them in Agents (Approve now) instead of changing the role");
    if (target.agentStatus === "NONE" || target.agentStatus === "PENDING") agentStatus = "APPROVED";
  } else if (target.role === "AGENT") {
    agentStatus = "NONE";
    if (role === "USER") {
      ({ count: listingsDeactivated } = await db.property.updateMany({ where: { agentId: userId, status: { in: ["ACTIVE", "PENDING"] } }, data: { status: "INACTIVE" } }));
    }
  }

  await db.user.update({
    where: { id: userId },
    data: { role, agentStatus, ...(agentStatus !== target.agentStatus && agentStatus === "APPROVED" ? { agentReviewedAt: new Date() } : {}) },
  });
  if (role === "AGENT") await syncAgencyMembershipForApprovedAgent(userId);
  else if (target.role === "AGENT") await detachAgencyMembership(userId);
  if (listingsDeactivated > 0) invalidatePublicCache(PUBLIC_CACHE_TAGS.properties, PUBLIC_CACHE_TAGS.areas);
  await notifyUser(userId, "Your account role changed", `An administrator set your account role to ${role}.`, undefined, "ACCOUNT");
  await auditLog({
    source: "admin",
    action: "user_role_change",
    message: `Role of ${target.email} changed ${target.role} -> ${role}`,
    meta: auditMeta(actor, { userId, from: target.role, to: role, agentStatus, listingsDeactivated, reason: reason ?? null }),
  });
  return { changed: true, agentStatus, listingsDeactivated };
}
