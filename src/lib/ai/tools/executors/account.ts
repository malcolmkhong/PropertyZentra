/**
 * Own-account tools — profile, price / saved-search alerts and the agent application.
 * They act for the signed-in user only (ctx.userId) and call the same services as the
 * account / agent routes, so the rules are those of the forms.
 */
import { db } from "@/lib/core/db";
import { NOTIFICATION_FLAGS, PROFILE_SELECT, updateAccountProfile, updateAgentProfile } from "@/lib/services/profile";
import { ALERT_CONDITIONS, alertText, checkPriceAlert, createPriceAlert, listPriceAlerts, setSavedSearchAlerts, updatePriceAlert } from "@/lib/services/alerts";
import { applyAsAgent } from "@/lib/services/agents";
import { formatRM } from "@/lib/core/format";
import { parseChoice } from "@/lib/services/service-utils";
import { has, argText, argNumber, toFlag, resolveArea, resolveListing, rejectUnknownArgs, preflightPassed } from "./shared";
import type { ExecutorMap, ToolArgs } from "./types";

const AGENT_PROFILE_FIELDS = ["name", "phone", "agency", "license", "bio", "avatar"] as const;
const ACCOUNT_PROFILE_FIELDS = ["name", "phone", "bio", "agency"] as const;

/** Notification flags as booleans (the account route accepts real booleans only). */
function flags(args: ToolArgs): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const k of NOTIFICATION_FLAGS) {
    if (!has(args, k)) continue;
    const v = args[k];
    if (typeof v !== "boolean" && !["true", "false"].includes(String(v).toLowerCase())) throw new Error(`${k} must be true or false`);
    out[k] = toFlag(v);
  }
  return out;
}

export const accountExecutors: ExecutorMap = {
  // ---- Profile (PATCH /api/account, PUT /api/agent/profile) ----
  async profile_update(args, ctx) {
    const agent = ctx.role === "AGENT";
    rejectUnknownArgs(args, [...(agent ? AGENT_PROFILE_FIELDS : ACCOUNT_PROFILE_FIELDS), ...NOTIFICATION_FLAGS]);
    const changed: string[] = [];
    const notificationFlags = flags(args); // validated before anything is saved
    if (ctx.dryRun) {
      if (![...AGENT_PROFILE_FIELDS, ...ACCOUNT_PROFILE_FIELDS, ...NOTIFICATION_FLAGS].some((k) => has(args, k))) throw new Error("Nothing to update");
      return preflightPassed({ target: { label: "Your profile", href: agent ? "/agent/profile" : "/account" }, before: (await db.user.findUnique({ where: { id: ctx.userId }, select: PROFILE_SELECT })) ?? undefined });
    }
    if (agent && AGENT_PROFILE_FIELDS.some((k) => has(args, k))) {
      // the agent business profile is saved as a whole — untouched fields keep their stored values
      const me = await db.user.findUnique({ where: { id: ctx.userId }, select: { name: true, phone: true, agency: true, license: true, bio: true, avatar: true } });
      if (!me) throw new Error("Account not found.");
      const merged = Object.fromEntries(AGENT_PROFILE_FIELDS.map((k) => [k, has(args, k) ? (args[k] ?? "") : (me[k] ?? "")]));
      await updateAgentProfile(ctx.userId, merged);
      changed.push(...AGENT_PROFILE_FIELDS.filter((k) => has(args, k)));
    }
    const accountBody: Record<string, unknown> = { ...notificationFlags };
    if (!agent) for (const k of ACCOUNT_PROFILE_FIELDS) if (has(args, k)) accountBody[k] = args[k] === null ? "" : String(args[k]);
    if (Object.keys(accountBody).length > 0) {
      await updateAccountProfile(ctx.userId, accountBody);
      changed.push(...Object.keys(accountBody));
    }
    if (changed.length === 0) throw new Error(`Nothing to update — pass any of: ${[...(agent ? AGENT_PROFILE_FIELDS : ACCOUNT_PROFILE_FIELDS), ...NOTIFICATION_FLAGS].join(", ")}`);
    return { summary: `Your profile was updated: ${changed.join(", ")}.`, link: agent ? "/agent/profile" : "/account" };
  },

  // ---- Alerts (GET / POST / PATCH /api/alerts, PATCH /api/saved-searches) ----
  async alerts_list(_args, ctx) {
    const [alerts, searches] = await Promise.all([
      listPriceAlerts(ctx.userId),
      db.savedSearch.findMany({ where: { userId: ctx.userId }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, name: true, alertsEnabled: true } }),
    ]);
    const target = (a: (typeof alerts)[number]) => a.property?.title ?? a.area?.name ?? "—";
    const state = (a: (typeof alerts)[number]) => (a.active ? "Active" : "Paused");
    return {
      summary: `${alerts.length} price alert(s)${alerts.length ? `: ${alerts.map((a) => `${alertText(a)} — ${state(a)} (id ${a.id})`).join("; ")}` : ""}. ${searches.length} saved search(es)${searches.length ? `: ${searches.map((s) => `${s.name} — email alerts ${s.alertsEnabled ? "on" : "off"} (id ${s.id})`).join("; ")}` : ""}.`,
      table: alerts.length ? { columns: ["Watching", "Condition", "Target", "Status"], rows: alerts.map((a) => [target(a), a.condition === "ABOVE" ? "Above" : "Below", formatRM(a.targetPrice), state(a)]) } : undefined,
      link: "/account/alerts",
    };
  },

  async alert_write(args, ctx) {
    rejectUnknownArgs(args, ["action", "id", "property", "area", "targetPrice", "condition", "savedSearchId", "alertsEnabled"]);
    if (has(args, "savedSearchId")) {
      const enabled = args.alertsEnabled;
      if (typeof enabled !== "boolean" && !["true", "false"].includes(String(enabled).toLowerCase())) throw new Error("alertsEnabled (true or false) is required with savedSearchId");
      if (ctx.dryRun) {
        const search = await db.savedSearch.findFirst({ where: { id: argText(args, "savedSearchId") ?? "", userId: ctx.userId }, select: { name: true, alertsEnabled: true } });
        if (!search) throw new Error("Saved search not found among your saved searches");
        return preflightPassed({ target: { label: `Saved search "${search.name}"`, href: "/account/saved-searches" }, before: { alertsEnabled: search.alertsEnabled } });
      }
      const savedSearch = await setSavedSearchAlerts(ctx.userId, { id: argText(args, "savedSearchId"), alertsEnabled: toFlag(enabled) });
      return { summary: `Email alerts for saved search "${savedSearch.name}" are now ${savedSearch.alertsEnabled ? "on" : "off"}.`, link: "/account/saved-searches" };
    }
    const action = parseChoice(args.action, ["CREATE", "PAUSE", "RESUME", "SET_PRICE"], "action", { ADD: "CREATE", NEW: "CREATE", STOP: "PAUSE", DISABLE: "PAUSE", ENABLE: "RESUME", START: "RESUME", UPDATE: "SET_PRICE", CHANGE_PRICE: "SET_PRICE" });
    if (!action) throw new Error("action is required: create | pause | resume | set_price (or pass savedSearchId + alertsEnabled)");
    if (action === "CREATE") {
      const propertyRef = argText(args, "property");
      const areaRef = argText(args, "area");
      let areaId: string | undefined;
      if (areaRef) {
        const area = await resolveArea(areaRef);
        if (!area) throw new Error(`Area "${areaRef}" not found — pass an area id, slug or exact name`);
        areaId = area.id;
      }
      let propertyId: string | undefined;
      if (propertyRef) {
        // id, slug, a pasted /property/<slug> link or the exact title (the alert form's free text)
        const property = await resolveListing(propertyRef);
        if (!property) throw new Error(`Listing "${propertyRef}" not found — pass its id, slug, link or exact title`);
        propertyId = property.id;
      }
      const condition = parseChoice(args.condition, ALERT_CONDITIONS, "condition", { UNDER: "BELOW", LESS_THAN: "BELOW", DROPS_BELOW: "BELOW", OVER: "ABOVE", MORE_THAN: "ABOVE", RISES_ABOVE: "ABOVE" }) ?? undefined;
      const body = { propertyId, areaId, targetPrice: args.targetPrice, condition };
      if (ctx.dryRun) {
        // same rules as the account page (incl. no second identical active alert)
        const checked = await checkPriceAlert(ctx.userId, body);
        const notes = checked.others.length ? [`You also have ${checked.others.length === 1 ? "this active alert" : "these active alerts"} on it: ${checked.others.join("; ")}.`] : [];
        return preflightPassed({ target: { label: `New price alert: ${checked.label}`, href: "/account/alerts" }, notes });
      }
      const alert = await createPriceAlert(ctx.userId, body);
      return { summary: `Price alert created: ${alertText(alert)} (active).`, link: "/account/alerts" };
    }
    const id = argText(args, "id");
    if (!id) throw new Error("id (the price alert id from your alerts list) is required");
    if (ctx.dryRun) {
      const existing = await db.priceAlert.findFirst({ where: { id, userId: ctx.userId }, include: { property: { select: { title: true } }, area: { select: { name: true } } } });
      if (!existing) throw new Error("Price alert not found among your alerts");
      return preflightPassed({ target: { label: `Your price alert: ${alertText(existing)}`, href: "/account/alerts" }, before: { active: existing.active, targetPrice: existing.targetPrice } });
    }
    const body = action === "SET_PRICE" ? { id, targetPrice: argNumber(args, "targetPrice") ?? args.targetPrice } : { id, active: action === "RESUME" };
    const alert = await updatePriceAlert(ctx.userId, body);
    return { summary: `Price alert ${alertText(alert)} — ${alert.active ? "active" : "paused"}.`, link: "/account/alerts" };
  },

  // ---- Agent application (POST /api/agent/apply) ----
  async agent_apply(args, ctx) {
    rejectUnknownArgs(args, ["agency", "license", "phone", "bio"]);
    if (ctx.dryRun) return preflightPassed({ target: { label: "Your agent application", href: "/account/agent-application" } });
    await applyAsAgent(ctx.userId, args, "ai_chat");
    return { summary: "Your agent application was submitted (status PENDING). An administrator reviews it; portal access starts once it is approved.", link: "/account/agent-application" };
  },
};
