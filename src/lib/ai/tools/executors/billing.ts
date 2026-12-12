/** Billing tools — AI credit balances / adjustments and paid API subscriptions. */
import { db } from "@/lib/core/db";
import { adminAdjustCredits, formatSignedSen, isCreditExempt, isCreditsEnabled } from "@/lib/payments/credits";
import { formatDate, formatSen } from "@/lib/core/format";
import { changeApiSubscription } from "@/lib/services/api-subscriptions";
import { checkDailyBonus, dailyBonusText, setDailyBonus } from "@/lib/services/daily-bonus";
import { parseChoice } from "@/lib/services/service-utils";
import { argText, argNumber, codeLabel, resolveUser, rejectUnknownArgs, preflightPassed, whenText } from "./shared";
import type { ExecutorMap } from "./types";

const when = whenText;

export const billingExecutors: ExecutorMap = {
  // ---- Reads: credits (mirrors GET /api/admin/credits(+/history) and GET /api/account/credits) ----
  async credits_read(args, ctx) {
    if (ctx.role === "ADMIN") {
      const ref = argText(args, "user");
      if (ref) {
        const user = await resolveUser(ref);
        const [me, history] = await Promise.all([
          db.user.findUnique({ where: { id: user.id }, select: { credits: true } }),
          db.creditTransaction.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 10, select: { delta: true, balanceAfter: true, reason: true, note: true, createdAt: true } }),
        ]);
        return {
          summary: `${user.name} <${user.email}> has ${formatSen(me?.credits ?? 0)} in credits. Last ${history.length} movement(s): ${history.map((t) => `${formatSignedSen(t.delta)} ${t.reason}`).join("; ") || "none"}.`,
          table: history.length ? { columns: ["When", "Change", "Balance", "Reason", "Note"], rows: history.map((t) => [when(t.createdAt), formatSignedSen(t.delta), formatSen(t.balanceAfter), t.reason, t.note ?? ""]) } : undefined,
          link: "/admin/credits",
        };
      }
      const q = argText(args, "query");
      const users = await db.user.findMany({
        where: q ? { OR: [{ name: { contains: q } }, { email: { contains: q } }] } : undefined,
        orderBy: { credits: "desc" },
        take: Math.min(20, Math.max(1, argNumber(args, "limit") ?? 10)),
        select: { name: true, email: true, role: true, credits: true },
      });
      const total = await db.user.aggregate({ _sum: { credits: true }, _count: { _all: true } });
      return {
        summary: `${total._count._all} account(s) hold ${formatSen(total._sum.credits ?? 0)} in credits. ${q ? `Matching "${q}"` : "Largest balances"}: ${users.map((u) => `${u.name} <${u.email}> ${formatSen(u.credits)}`).join("; ") || "none"}.`,
        table: { columns: ["Name", "Email", "Role", "Balance"], rows: users.map((u) => [u.name, u.email, codeLabel(u.role), formatSen(u.credits)]) },
        link: "/admin/credits",
      };
    }
    // agents / users: own balance only
    const [me, history, enabled] = await Promise.all([
      db.user.findUnique({ where: { id: ctx.userId }, select: { credits: true, role: true } }),
      db.creditTransaction.findMany({ where: { userId: ctx.userId }, orderBy: { createdAt: "desc" }, take: 10, select: { delta: true, balanceAfter: true, reason: true, createdAt: true } }),
      isCreditsEnabled(),
    ]);
    const exempt = me ? await isCreditExempt(me.role) : false;
    return {
      summary: `Your credit balance is ${formatSen(me?.credits ?? 0)}${!enabled ? " (credits are switched off on this platform)" : exempt ? " (your role is exempt from charges)" : ""}. Recent: ${history.map((t) => `${formatSignedSen(t.delta)} ${t.reason}`).join("; ") || "no movements yet"}.`,
      table: history.length ? { columns: ["When", "Change", "Balance", "Reason"], rows: history.map((t) => [when(t.createdAt), formatSignedSen(t.delta), formatSen(t.balanceAfter), t.reason]) } : undefined,
      link: "/account/credits",
    };
  },

  // ---- Writes: credits (same rule as POST /api/admin/credits) ----
  async credits_adjust(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    rejectUnknownArgs(args, ["user", "amount", "unit", "note"]);
    const target = await resolveUser(argText(args, "user"));
    const unit = parseChoice(args.unit, ["SEN", "RM"], "unit", { MYR: "RM", RINGGIT: "RM", CENTS: "SEN" }) ?? "SEN";
    const amount = argNumber(args, "amount");
    if (amount === undefined) throw new Error("amount is required (positive to add credits, negative to deduct)");
    const delta = unit === "RM" ? Math.round(amount * 100) : amount;
    if (unit === "SEN" && !Number.isInteger(delta)) throw new Error("amount in sen must be a whole number (or pass unit: \"RM\")");
    if (delta === 0) throw new Error("amount must not be zero");
    if (ctx.dryRun) {
      const balance = (await db.user.findUnique({ where: { id: target.id }, select: { credits: true } }))?.credits ?? 0;
      if (balance + delta < 0) throw new Error(`${target.name} has only ${formatSen(balance)} — a balance cannot go below zero`);
      return preflightPassed({ target: { label: `${target.name} <${target.email}>`, href: "/admin/credits" }, before: { credits: formatSen(balance) } });
    }
    const adjustment = await adminAdjustCredits({ userId: target.id, delta, note: argText(args, "note") ?? `Adjusted via AI assistant by ${ctx.userName}`, actorId: ctx.userId });
    return {
      summary: `${delta > 0 ? "Added" : "Deducted"} ${formatSen(Math.abs(adjustment.delta))} ${delta > 0 ? "to" : "from"} ${adjustment.name} <${adjustment.email}>: balance ${formatSen(adjustment.balanceBefore)} → ${formatSen(adjustment.balanceAfter)} (ledger reason ADMIN_ADJUST).`,
      link: "/admin/credits",
    };
  },

  // ---- Writes: a member's extra daily AI messages (same rules as PUT /api/admin/users/[id]/daily-bonus) ----
  async daily_bonus_set(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    rejectUnknownArgs(args, ["user", "extra", "until", "note"]);
    const target = await resolveUser(argText(args, "user"));
    const input = { extra: args.extra, until: argText(args, "until") ?? null, note: args.note };
    if (ctx.dryRun) {
      const { user, extra, until, before } = await checkDailyBonus(target.id, input);
      if (extra === 0 && !before) throw new Error(`${user.name} has no extra daily messages to remove.`);
      return preflightPassed({
        target: { label: `${user.name} <${user.email}>`, href: "/admin/users" },
        before: { dailyBonus: before ? dailyBonusText(before) : "None" },
        notes: [`${extra > 0 ? `${dailyBonusText({ extra, until })}` : "No extra messages"} on top of the platform's daily free messages (Malaysia days).`],
      });
    }
    const result = await setDailyBonus(target.id, input, { id: ctx.userId, name: ctx.userName, via: "ai_chat" });
    return {
      summary: result.bonus ? `${result.user.name} now has ${result.bonus.text} (on top of the daily free messages); they were notified.` : `Extra daily AI messages removed for ${result.user.name}.`,
      link: "/admin/users",
    };
  },

  // ---- Writes: API subscriptions (same rule as POST /api/admin/api-subscriptions) ----
  async api_subscription_write(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    rejectUnknownArgs(args, ["action", "ownerEmail", "months", "note"]);
    const action = parseChoice(args.action, ["grant", "cancel"], "action", { GRANT: "grant", EXTEND: "grant", RENEW: "grant", CANCEL: "cancel", REVOKE: "cancel" }) ?? "grant";
    const months = argNumber(args, "months");
    if (months !== undefined && (!Number.isInteger(months) || months < 1 || months > 60)) throw new Error("months must be a whole number from 1 to 60");
    if (ctx.dryRun) {
      const ownerEmail = argText(args, "ownerEmail")?.toLowerCase();
      const owner = ownerEmail ? await db.user.findUnique({ where: { email: ownerEmail }, select: { name: true, role: true } }) : null;
      if (!owner) throw new Error(`No account with the email "${ownerEmail ?? ""}"`);
      if (owner.role === "ADMIN") throw new Error("Admin accounts never need an API subscription");
      return preflightPassed({ target: { label: `API subscription of ${owner.name}`, href: "/admin/api-keys" } });
    }
    const admin = await db.user.findUnique({ where: { id: ctx.userId }, select: { email: true } });
    const change = await changeApiSubscription({ action, ownerEmail: argText(args, "ownerEmail"), months, note: argText(args, "note") }, { id: ctx.userId, email: admin?.email ?? ctx.userName, name: ctx.userName, via: "ai_chat" });
    return {
      summary: change.action === "cancel"
        ? `API subscription of ${change.owner.name} cancelled — their /api/v1 keys are refused from the next request.`
        : `API subscription of ${change.owner.name} active until ${formatDate(change.subscription.expiresAt)} (+${change.months} month(s), plan PRO).`,
      link: "/admin/api-keys",
    };
  },
};
