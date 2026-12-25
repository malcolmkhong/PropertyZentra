/**
 * Extra daily AI messages for one member (G11 part 1): an admin adds N free chat messages per
 * Malaysia day on top of the platform's daily free messages, permanently or until a date (inclusive).
 *
 * Stored in the Setting row DAILY_BONUS_KEY as { [userId]: DailyBonusEntry } (no schema change);
 * src/lib/payments/credits.ts reads it (readDailyBonus) when it computes the member's daily allowance.
 * Used by /api/admin/users/[id]/daily-bonus and the admin AI tool daily_bonus_set.
 */
import { ServiceError, type ServiceActor } from "./service-utils";
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { notifyUser } from "@/lib/notifications/notify";
import { formatDate, malaysiaIsoDate } from "@/lib/core/format";
import { DAILY_BONUS_KEY, readDailyBonus, type DailyBonusEntry } from "@/lib/payments/credits";

export const MAX_DAILY_BONUS = 1000;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** A refused change; message is safe to show, status is the HTTP status. */
export class DailyBonusError extends ServiceError {
  constructor(message: string, status = 400) { super(message, status, { component: "payments:credits" }); }
}

type Bonuses = Record<string, DailyBonusEntry>;

async function readAll(): Promise<Bonuses> {
  const row = await db.setting.findUnique({ where: { key: DAILY_BONUS_KEY }, select: { value: true } });
  try {
    const parsed: unknown = JSON.parse(row?.value ?? "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Bonuses) : {};
  } catch {
    return {};
  }
}

/** Without the entries whose last day has passed (Malaysia dates). */
function withoutExpired(all: Bonuses, today: string): Bonuses {
  return Object.fromEntries(Object.entries(all).filter(([, entry]) => entry && (entry.until === null || entry.until >= today)));
}

async function writeAll(all: Bonuses): Promise<void> {
  const value = JSON.stringify(all);
  await db.setting.upsert({ where: { key: DAILY_BONUS_KEY }, create: { key: DAILY_BONUS_KEY, value, group: "credits", label: "Extra daily AI messages per member" }, update: { value } });
}

/** "+5 messages a day until 31 Dec 2026" / "+5 messages a day, no end date". */
export function dailyBonusText(entry: { extra: number; until: string | null }): string {
  return `+${entry.extra} AI message${entry.extra === 1 ? "" : "s"} a day${entry.until ? ` until ${formatDate(new Date(`${entry.until}T12:00:00+08:00`))}` : ", no end date"}`;
}

async function member(userId: string) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true, role: true, status: true } });
  if (!user) throw new DailyBonusError("User not found.", 404);
  if (user.role !== "USER") throw new DailyBonusError(`${user.name} is ${user.role === "ADMIN" ? "an admin" : "an agent"} — agents and admins are not limited to daily free messages.`);
  return user;
}

/** The member's current extra messages (null when none or expired). */
export async function getDailyBonus(userId: string): Promise<(DailyBonusEntry & { text: string }) | null> {
  await member(userId);
  const active = await readDailyBonus(userId);
  if (!active) return null;
  const stored = (await readAll())[userId];
  return { ...stored, extra: active.extra, until: active.until, text: dailyBonusText(active) };
}

/**
 * Checks without writing (the AI preflight uses it): extra a whole number 1..MAX_DAILY_BONUS, or
 * 0 / null to remove; until YYYY-MM-DD (Malaysia date, inclusive) not before today, or null = no end.
 */
export async function checkDailyBonus(userId: string, input: { extra?: unknown; until?: unknown }) {
  const user = await member(userId);
  const raw = input.extra === null || input.extra === undefined || input.extra === "" ? 0 : Number(input.extra);
  if (!Number.isInteger(raw) || raw < 0 || raw > MAX_DAILY_BONUS) throw new DailyBonusError(`Extra messages must be a whole number from 1 to ${MAX_DAILY_BONUS} (0 removes them).`);
  const today = malaysiaIsoDate(new Date());
  const untilText = typeof input.until === "string" ? input.until.trim() : "";
  if (input.until !== undefined && input.until !== null && untilText && !DATE_ONLY.test(untilText)) throw new DailyBonusError("The end date must be a date (YYYY-MM-DD, Malaysia time).");
  if (untilText && Number.isNaN(new Date(`${untilText}T00:00:00+08:00`).getTime())) throw new DailyBonusError("The end date is not a real date.");
  if (untilText && untilText < today) throw new DailyBonusError("The end date is in the past.");
  const before = await readDailyBonus(userId);
  return { user, extra: raw, until: raw > 0 ? untilText || null : null, before };
}

/** Give (or change) a member's extra daily messages; extra 0 removes them. The member is notified. */
export async function setDailyBonus(userId: string, input: { extra?: unknown; until?: unknown; note?: unknown }, actor: ServiceActor) {
  const { user, extra, until, before } = await checkDailyBonus(userId, input);
  if (extra === 0 && !before) throw new DailyBonusError(`${user.name} has no extra daily messages to remove.`);
  const today = malaysiaIsoDate(new Date());
  const all = withoutExpired(await readAll(), today);
  const note = typeof input.note === "string" && input.note.trim() ? input.note.trim().slice(0, 200) : undefined;
  if (extra === 0) delete all[userId];
  else all[userId] = { extra, until, ...(note ? { note } : {}), by: actor.id, at: new Date().toISOString() };
  await writeAll(all);

  const now = extra > 0 ? { extra, until } : null;
  if (now) await notifyUser(user.id, "Extra AI messages for you", `You now have ${dailyBonusText(now)} with the PropertyZentra assistant.`, "/account", "ACCOUNT");
  await auditLog({
    source: "admin",
    action: "daily_bonus",
    message: now ? `${dailyBonusText(now)} for ${user.email} by ${actor.name}` : `Extra daily AI messages removed for ${user.email} by ${actor.name}`,
    meta: { userId: user.id, extra, until, before, note: note ?? null, adminId: actor.id, by: actor.name, ...(actor.via ? { via: actor.via } : {}) },
  });
  return { user: { id: user.id, name: user.name, email: user.email }, bonus: now ? { ...now, text: dailyBonusText(now) } : null, before };
}
