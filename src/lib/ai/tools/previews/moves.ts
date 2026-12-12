/**
 * Per-tool previews for tools whose arguments name an action ("publish", "suspend", paused: true)
 * instead of field values: the change the action makes, as field · before → after, taken from the
 * same moves the executors apply (e.g. LISTING_MODERATION in executors/listings-properties.ts).
 * Also says which actions are sensitive (the card asks once more before Approve).
 */
import { formatDateTime, formatSen } from "@/lib/core/format";
import { dailyBonusText } from "@/lib/services/daily-bonus";
import type { ToolArgs } from "@/lib/ai/tools/executors";
import { malaysiaDateTimeArg } from "@/lib/ai/tools/executors/shared";
import { change, displayValue, fieldLabel, type ActionChange } from "./fields";

type Before = Record<string, unknown>;
type MoveBuilder = (args: ToolArgs, before: Before) => ActionChange[] | null;

const text = (value: unknown) => (typeof value === "string" ? value.trim().toLowerCase() : "");
const flag = (value: unknown) => (value === true || text(value) === "true" ? true : value === false || text(value) === "false" ? false : undefined);

/** A move the executor makes for an action word: { status: "ACTIVE" } etc. */
function moveTo(moves: Record<string, Record<string, unknown>>, args: ToolArgs, before: Before, defaultAction?: string): ActionChange[] | null {
  const move = moves[text(args.action) || defaultAction || ""];
  return move ? Object.entries(move).map(([field, after]) => change(field, before[field], after)) : null;
}

/** Notes the action carries (reason, note) as an extra "after"-only row. */
function withNote(changes: ActionChange[] | null, args: ToolArgs, ...fields: string[]): ActionChange[] | null {
  if (!changes) return null;
  const noted = fields.filter((f) => displayValue(f, args[f]) !== null).map((f) => change(f, null, args[f]));
  return [...changes, ...noted];
}

/** A date/time row, shown in Malaysia time like the calendar and viewing screens. */
function timeChange(field: string, label: string, before: unknown, after: unknown): ActionChange {
  const shown = (value: unknown): string | null => {
    if (value === undefined || value === null || value === "") return null;
    const raw = malaysiaDateTimeArg({ [field]: value }, field) ?? String(value);
    const at = new Date(raw);
    return Number.isNaN(at.getTime()) ? displayValue(field, value) : formatDateTime(at);
  };
  return { field, label, before: shown(before), after: shown(after) };
}

/** "RM 12.50" (preflight before of credits_adjust) → 1250 sen. */
function senOf(value: unknown): number | null {
  const match = typeof value === "string" ? value.replace(/,/g, "").match(/-?\d+(\.\d+)?/) : null;
  return match ? Math.round(Number(match[0]) * 100) : null;
}

const MOVES: Record<string, MoveBuilder> = {
  property_moderate: (args, before) => withNote(moveTo({
    publish: { status: "ACTIVE" }, unpublish: { status: "INACTIVE" }, reject: { status: "REJECTED" },
    verify: { verification: "VERIFIED" }, unverify: { verification: "UNVERIFIED" },
  }, args, before), args, "reason"),
  project_publish: (args, before) => moveTo({
    publish: { status: "ACTIVE" }, unpublish: { status: "INACTIVE" }, pending: { status: "PENDING" }, verify: { verified: true }, unverify: { verified: false },
  }, args, before),
  blog_publish: (args, before) => args.scheduledAt
    ? [change("status", before.status, "SCHEDULED"), change("scheduledAt", before.scheduledAt, args.scheduledAt)]
    : [change("status", before.status, "PUBLISHED")],
  blog_archive: (args, before) => withNote([change("status", before.status, "ARCHIVED")], args, "reason"),
  news_publish: (_args, before) => [change("status", before.status, "PUBLISHED")],
  news_archive: (args, before) => withNote([change("status", before.status, "ARCHIVED")], args, "reason"),
  user_update: (args, before) => {
    const action = text(args.action).replace(/-/g, "_") || (args.role ? "set_role" : "");
    if (action === "set_role") return [change("role", before.role, typeof args.role === "string" ? args.role.toUpperCase() : args.role)];
    return withNote(moveTo({ suspend: { status: "SUSPENDED" }, ban: { status: "SUSPENDED" }, reinstate: { status: "ACTIVE" }, unsuspend: { status: "ACTIVE" }, unban: { status: "ACTIVE" } }, { action }, before), args, "reason");
  },
  agent_application_decide: (args, before) => withNote(moveTo({ approve: { agentStatus: "APPROVED" }, reject: { agentStatus: "REJECTED" } }, args, before), args, "note"),
  agent_suspend: (args, before) => withNote(moveTo({ suspend: { agentStatus: "SUSPENDED" }, reinstate: { agentStatus: "APPROVED" } }, args, before, "suspend"), args, "note"),
  automation_toggle: (args, before) => {
    const paused = flag(args.paused);
    if (paused === undefined) return null;
    return [change("status", before.status, paused ? "PAUSED" : text(args.type) === "workflow" ? "ACTIVE" : "IDLE")];
  },
  api_key_revoke: (_args, before) => [change("revoked", before.revoked, "yes")],
  viewing_cancel: (_args, before) => [change("status", before.status, "CANCELLED")],
  appointment_update: (args, before) => {
    const status = text(args.status) ? String(args.status).toUpperCase().replace(/[\s-]/g, "_") : null;
    if (!status) return null;
    const rows: ActionChange[] = [change("status", before.status, status)];
    if (status === "PROPOSED") rows.push(timeChange("proposedAt", "Proposed time", before.proposedAt, args.proposedAt));
    return withNote(rows, args, "responseNote");
  },
  appointment_propose_time: (args, before) => withNote([
    change("status", before.status, "PROPOSED"),
    timeChange("proposedAt", "Proposed time", before.proposedAt, args.proposedAt),
  ], args, "reason"),
  appointment_respond_proposal: (args, before) => {
    const status = args.accept === true ? "SCHEDULED" : args.accept === false ? "DECLINED" : text(args.status) ? String(args.status).toUpperCase() : null;
    if (!status) return null;
    return withNote([change("status", before.status, status)], args, "reason");
  },
  appointment_mark_no_show: (_args, before) => [change("status", before.status, "NO_SHOW")],
  calendar_entry_write: (args, before) => {
    const action = text(args.action);
    if (action === "cancel") return [change("status", before.status ?? "ACTIVE", "CANCELLED")];
    const rows: ActionChange[] = [];
    const fields = ["kind", "title", "location", "notes"] as const;
    for (const field of fields) {
      if (args[field] !== undefined) rows.push(change(field, before[field], args[field]));
    }
    if (args.startsAt !== undefined || action === "create") rows.push(timeChange("startsAt", "Starts at", before.startsAt, args.startsAt));
    if (args.endsAt !== undefined) rows.push(timeChange("endsAt", "Ends at", before.endsAt, args.endsAt));
    return rows.length ? rows : null;
  },
  availability_write: (args, before) => Object.entries(args)
    .filter(([, value]) => value !== undefined)
    .map(([field, value]) => change(field, before[field], value)),
  approval_decide: (args, before) => {
    const action = text(args.action);
    const after = action === "approve" ? "APPROVED" : action === "reject" ? "REJECTED" : null;
    return after ? withNote([change("status", before.status, after)], args, "notes") : null;
  },
  api_resource_toggle: (args) => {
    const enabled = flag(args.enabled);
    return enabled === undefined ? null : [change("enabled", null, enabled)];
  },
  api_subscription_write: (args) => {
    const cancel = ["cancel", "revoke"].includes(text(args.action));
    const months = Number(args.months ?? 12);
    return withNote([{ field: "subscription", label: "API subscription", before: null, after: cancel ? "Cancelled" : `Granted / extended by ${months} month(s) (PRO)` }], args, "note");
  },
  credits_adjust: (args, before) => {
    const amount = Number(args.amount);
    if (!Number.isFinite(amount) || amount === 0) return null;
    const delta = text(args.unit) === "rm" ? Math.round(amount * 100) : amount;
    const balance = senOf(before.credits);
    const after = balance === null ? `${delta > 0 ? "+" : "−"}${formatSen(Math.abs(delta))}` : formatSen(balance + delta);
    return withNote([{ field: "credits", label: "Credit balance", before: balance === null ? null : formatSen(balance), after }], args, "note");
  },
  daily_bonus_set: (args, before) => {
    const extra = Number(args.extra ?? 0);
    if (!Number.isInteger(extra) || extra < 0) return null;
    const until = typeof args.until === "string" && args.until.trim() ? args.until.trim() : null;
    return withNote([{ field: "dailyBonus", label: "Extra daily AI messages", before: typeof before.dailyBonus === "string" ? before.dailyBonus : null, after: extra > 0 ? dailyBonusText({ extra, until }) : "None" }], args, "note");
  },
  alert_write: (args, before) => {
    const action = text(args.action);
    if (action === "pause" || action === "resume") return [change("active", before.active, action === "resume")];
    if (action === "set_price") return [change("targetPrice", before.targetPrice, args.targetPrice)];
    return null;
  },
};

/** Settings: the changed setting is named by `key`, its new value is `value`. */
function settingChange(args: ToolArgs, before: Before): ActionChange[] {
  const key = typeof args.key === "string" ? args.key : "value";
  return [{ field: key, label: fieldLabel(key), before: displayValue(key, before.value), after: displayValue(key, args.value) }];
}
MOVES.setting_update = settingChange;
MOVES.settings_write = settingChange;

/** The changes of an action-style tool; null = the tool sets fields (the generic list applies). */
export function moveChanges(toolName: string, args: ToolArgs, before: Before | undefined): ActionChange[] | null {
  const builder = MOVES[toolName];
  return builder ? builder(args, before ?? {}) : null;
}

/** Suspend an account, change a role, revoke a key, cancel a subscription: Approve asks once more (DESIGN D3). */
export function isSensitiveAction(toolName: string, args: ToolArgs): boolean {
  const action = text(args.action);
  switch (toolName) {
    case "user_update": return action !== "reinstate" && action !== "unsuspend" && action !== "unban";
    case "agent_suspend": return action !== "reinstate";
    case "api_key_revoke": return true;
    case "api_subscription_write": return action === "cancel" || action === "revoke";
    case "ai_provider_update": return true;
    case "calendar_entry_write": return action === "cancel";
    case "appointment_update": return ["declined", "cancelled", "no_show"].includes(text(args.status));
    case "appointment_respond_proposal": return args.accept === false || ["declined", "cancelled"].includes(text(args.status));
    case "appointment_mark_no_show": return true;
    default: return false;
  }
}
