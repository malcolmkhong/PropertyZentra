/** People tools — user accounts and agent applications. */
import { db } from "@/lib/core/db";
import type { Prisma } from "@prisma/client";
import { notifyUser } from "@/lib/notifications/notify";
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import { formatDate } from "@/lib/core/format";
import { argText, argNumber, codeLabel, resolveUser, auditAdmin, rejectUnknownArgs, countText, limitArg, whenText, preflightPassed } from "./shared";
import { parseChoice } from "@/lib/services/service-utils";
import type { ExecutorMap, ToolContext } from "./types";
import { decideAgent, setUserRole, type AgentRole, type LifecycleActor } from "@/lib/services/agents";
import { ensureDefaultConsents } from "@/features/consent";

const LIFECYCLE_ACTOR = (ctx: ToolContext): LifecycleActor => ({ id: ctx.userId, name: ctx.userName, via: "ai_chat" });

// ---- Helpers: content / people / enquiry write tools ----
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const peopleExecutors: ExecutorMap = {
  // ---- Reads: admin system ----
  async users_list(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    rejectUnknownArgs(args, ["query", "role", "status", "limit"]);
    const query = argText(args, "query");
    const role = parseChoice(args.role, ["USER", "AGENT", "ADMIN"], "role", { MEMBER: "USER", MEMBERS: "USER" });
    const status = parseChoice(args.status, ["ACTIVE", "SUSPENDED"], "status", { BANNED: "SUSPENDED" });
    const where: Prisma.UserWhereInput = { ...(role ? { role } : {}), ...(status ? { status } : {}), ...(query ? { OR: [{ name: { contains: query } }, { email: { contains: query } }] } : {}) };
    const [total, matching, byRole, users] = await Promise.all([
      db.user.count(),
      db.user.count({ where }),
      db.user.groupBy({ by: ["role"], _count: { _all: true } }),
      db.user.findMany({ where, orderBy: { createdAt: "desc" }, take: limitArg(args, 10, 30), select: { id: true, name: true, email: true, role: true, status: true, createdAt: true } }),
    ]);
    return {
      summary: `${total} account(s): ${byRole.map((r) => `${r._count._all} ${codeLabel(r.role)}`).join(", ")}. ${query || role || status ? "Matching" : "Newest"} accounts, newest first: ${countText(users.length, matching, "account(s)")}.\n${users.map((u, i) => `${i + 1}. ${u.name} <${u.email}> ${codeLabel(u.role)}, ${codeLabel(u.status)}, joined ${whenText(u.createdAt)} · id ${u.id}`).join("\n")}`,
      table: { columns: ["Name", "Email", "Role", "Status", "Joined"], rows: users.map((u) => [u.name, u.email, codeLabel(u.role), codeLabel(u.status), whenText(u.createdAt)]) },
      link: "/admin/users",
    };
  },
  // ---- Writes: users (mirrors admin user creation + PATCH /api/admin/users/[id]) ----
  async user_create(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const name = argText(args, "name") ?? "";
    const email = (argText(args, "email") ?? "").toLowerCase();
    const phone = argText(args, "phone")?.slice(0, 20);
    const role = (argText(args, "role") ?? "USER").toUpperCase();
    const agency = argText(args, "agency");
    const license = argText(args, "license");
    if (name.length < 2 || name.length > 80) throw new Error("name must be 2-80 characters");
    if (!EMAIL_RE.test(email) || email.length > 160) throw new Error("A valid email address is required");
    if (role !== "USER" && role !== "AGENT") throw new Error("role must be USER or AGENT — an account can be made an admin afterwards (Change user role / status)");
    if (agency && (agency.length < 2 || agency.length > 120)) throw new Error("agency must be 2-120 characters");
    if (license && (license.length < 3 || license.length > 40)) throw new Error("license (REN/REA no.) must be 3-40 characters");
    if (await db.user.findUnique({ where: { email }, select: { id: true } })) throw new Error(`An account with ${email} already exists`);
    if (ctx.dryRun) return preflightPassed({ target: { label: `New ${role} account ${email}` } });
    const tempPassword = randomBytes(9).toString("base64url"); // 12 chars — within Better Auth's 8-72 rule
    const passwordHash = bcrypt.hashSync(tempPassword, 10);
    const created = await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name, email,
          password: passwordHash,
          phone: phone || null,
          role,
          // keep role and agentStatus consistent (same rule as set-role)
          ...(role === "AGENT" ? { agentStatus: "APPROVED", agentReviewedAt: new Date(), agency: agency ?? null, license: license ?? null } : {}),
        },
        select: { id: true, name: true, email: true, role: true },
      });
      await tx.account.create({
        data: { userId: user.id, accountId: user.id, providerId: "credential", password: passwordHash },
      });
      await ensureDefaultConsents(user.id, "admin_created", tx);
      return user;
    });
    await auditAdmin(ctx, "user_create", `Created ${created.role} account ${created.email}`, { userId: created.id, role: created.role }); // never log the password
    return {
      // the password never goes into the summary (LLM / notifications / logs) — only the one-time result card
      summary: `Created ${created.role} account for ${created.name} <${created.email}>. The temporary password is shown once in the result card — share it with the user over a secure channel.`,
      data: { kind: "summary", item: { id: created.id, name: created.name, email: created.email, role: created.role, temporaryPassword: tempPassword } },
      secrets: [tempPassword],
      link: created.role === "AGENT" ? "/admin/agents" : "/admin/users",
    };
  },

  async user_update(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const target = await resolveUser(argText(args, "id") ?? argText(args, "email"));
    if (target.id === ctx.userId) throw new Error("You cannot change your own role or status through the assistant");
    const raw = (argText(args, "action") ?? (argText(args, "role") ? "set_role" : "")).toLowerCase().replace(/-/g, "_");
    const action = raw === "ban" ? "suspend" : raw === "unsuspend" || raw === "unban" ? "reinstate" : raw;
    const reason = argText(args, "reason");

    if (action === "suspend" || action === "reinstate") {
      if (target.role === "ADMIN") throw new Error("Admin accounts cannot be suspended — demote the account first (another active admin must remain)");
      const status = action === "suspend" ? "SUSPENDED" : "ACTIVE";
      if (target.status === status) throw new Error(`${target.name} is already ${status}`);
      if (ctx.dryRun) return preflightPassed({ target: { label: `${target.name} <${target.email}>`, href: "/admin/users" }, before: { status: target.status } });
      await db.user.update({ where: { id: target.id }, data: { status } });
      await notifyUser(
        target.id,
        status === "SUSPENDED" ? "Account suspended" : "Account reinstated",
        status === "SUSPENDED" ? "Your account has been suspended by an administrator. You can no longer sign in." : "Your account has been reinstated — welcome back.",
        undefined,
        "ACCOUNT",
      );
      await auditAdmin(ctx, action === "suspend" ? "user_suspend" : "user_unsuspend", `${action === "suspend" ? "Suspended" : "Reinstated"} user ${target.email}`, { userId: target.id, reason });
      return { summary: `${target.name} <${target.email}> is now ${status}${status === "SUSPENDED" ? " and can no longer sign in" : ""}.`, link: "/admin/users" };
    }

    if (action === "set_role") {
      const role = argText(args, "role")?.toUpperCase();
      if (!role || !["USER", "AGENT", "ADMIN"].includes(role)) throw new Error("role must be USER, AGENT or ADMIN");
      if (role === target.role) return { summary: `${target.name} already has role ${role} — nothing changed.`, link: "/admin/users" };
      if (target.role === "ADMIN") {
        const otherActiveAdmins = await db.user.count({ where: { role: "ADMIN", status: "ACTIVE", id: { not: target.id } } });
        if (otherActiveAdmins < 1) throw new Error("Cannot demote the last active administrator");
      }
      if (ctx.dryRun) return preflightPassed({ target: { label: `${target.name} <${target.email}>`, href: "/admin/users" }, before: { role: target.role } });
      const result = await setUserRole(target.id, role as AgentRole, LIFECYCLE_ACTOR(ctx), reason);
      return {
        summary: `${target.name} <${target.email}> role changed ${target.role} → ${role}${role === "AGENT" ? ` (agent status ${result.agentStatus})` : ""}${result.listingsDeactivated ? `; ${result.listingsDeactivated} listing(s) set INACTIVE` : ""}.`,
        link: "/admin/users",
      };
    }

    throw new Error("action must be suspend, reinstate or set_role");
  },

  // ---- Agent applications (mirrors /api/admin/agents + /api/admin/agents/[id]) ----
  async agent_applications_list(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const queue = (argText(args, "queue") ?? "pending").toLowerCase();
    const byQueue: Record<string, string> = { pending: "PENDING", approved: "APPROVED", suspended: "SUSPENDED", rejected: "REJECTED" };
    const where: Prisma.UserWhereInput = byQueue[queue] ? { agentStatus: byQueue[queue] } : { role: "AGENT" };
    const [items, pending, approved, suspended, rejected] = await Promise.all([
      db.user.findMany({
        where, orderBy: { updatedAt: "desc" }, take: Math.min(20, Math.max(1, argNumber(args, "limit") ?? 10)),
        select: { id: true, name: true, email: true, phone: true, agentStatus: true, agency: true, license: true, agentAppliedAt: true, agentReviewNote: true },
      }),
      db.user.count({ where: { agentStatus: "PENDING" } }),
      db.user.count({ where: { agentStatus: "APPROVED", role: "AGENT" } }),
      db.user.count({ where: { agentStatus: "SUSPENDED" } }),
      db.user.count({ where: { agentStatus: "REJECTED" } }),
    ]);
    return {
      summary: `Agent queues — pending ${pending}, approved ${approved}, suspended ${suspended}, rejected ${rejected}. ${byQueue[queue] ? queue : "All agents"}: ${items.map((u) => `${u.name} <${u.email}> (${u.agency ?? "—"}, REN ${u.license ?? "—"}) [${codeLabel(u.agentStatus)}] · id ${u.id}`).join("; ") || "none"}.`,
      table: { columns: ["Name", "Email", "Agency", "REN/REA", "Status", "Applied"], rows: items.map((u) => [u.name, u.email, u.agency ?? "—", u.license ?? "—", codeLabel(u.agentStatus), formatDate(u.agentAppliedAt)]) },
      link: "/admin/agents",
    };
  },

  async agent_application_decide(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const target = await resolveUser(argText(args, "id") ?? argText(args, "email"));
    const action = argText(args, "action")?.toLowerCase();
    if (action !== "approve" && action !== "reject") throw new Error("action must be approve or reject");
    const note = argText(args, "note")?.slice(0, 1000) ?? null;
    if (ctx.dryRun) return preflightPassed({ target: { label: `${target.name} <${target.email}>`, href: "/admin/agents" }, before: { agentStatus: target.agentStatus } });
    await decideAgent(target.id, action, LIFECYCLE_ACTOR(ctx), note);
    return action === "approve"
      ? { summary: `Approved ${target.name} <${target.email}> as an agent — role AGENT, portal access granted.`, link: "/admin/agents" }
      : { summary: `Rejected the agent application of ${target.name} <${target.email}>${note ? ` (note: ${note})` : ""}. They may re-apply.`, link: "/admin/agents" };
  },

  async agent_suspend(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const target = await resolveUser(argText(args, "id") ?? argText(args, "email"));
    const action = (argText(args, "action") ?? "suspend").toLowerCase();
    if (action !== "suspend" && action !== "reinstate") throw new Error("action must be suspend or reinstate");
    const note = argText(args, "note")?.slice(0, 1000) ?? null;
    if (ctx.dryRun) return preflightPassed({ target: { label: `${target.name} <${target.email}>`, href: "/admin/agents" }, before: { agentStatus: target.agentStatus } });
    const result = await decideAgent(target.id, action, LIFECYCLE_ACTOR(ctx), note);
    return action === "suspend"
      ? { summary: `Suspended agent ${target.name} <${target.email}>: portal access revoked, ${result.listingsDeactivated} listing(s) set INACTIVE. Reversible with action=reinstate.`, link: "/admin/agents" }
      : { summary: `Reinstated agent ${target.name} <${target.email}>. Their listings stay INACTIVE until they reactivate them.`, link: "/admin/agents" };
  },
};
