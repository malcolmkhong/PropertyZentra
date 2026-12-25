/** Helpers shared by the tool executors: argument parsing, record resolvers, audit rows. */
import { db } from "@/lib/core/db";
import { isLicenseVerificationActive } from "@/lib/auth/permissions";
import { slugify, textOrNull } from "@/lib/property/server/listing-fields";
import { auditLog } from "@/lib/core/audit";
import { ServiceError, isBlank, tryParseFlag, tryParseNumber } from "@/lib/core/validation";
import { enumCodeLabel, formatDateTime } from "@/lib/core/format";
import type { PreflightTarget, ToolArgs, ToolContext, ToolResult } from "./types";

/** Text argument, trimmed; undefined when missing, blank or not a string. */
export function argText(args: ToolArgs, key: string): string | undefined {
  const v = args[key];
  return isBlank(v) || typeof v !== "string" ? undefined : v.trim();
}

/** Numeric argument (numeric strings accepted); undefined when missing or not a number. */
export function argNumber(args: ToolArgs, key: string): number | undefined {
  const parsed = tryParseNumber(args[key]);
  return parsed === null || parsed === undefined ? undefined : parsed;
}

/** True when the model passed the key at all (null / "" count — they clear optional fields). */
export function has(args: ToolArgs, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(args, key) && args[key] !== undefined;
}

/** Enum value as the admin selects send it ("semi detached" -> "SEMI_DETACHED"). */
export function toEnumCode(v: unknown): string | null {
  const text = textOrNull(v);
  return text ? text.toUpperCase().replace(/[\s-]+/g, "_") : null;
}

/** Page size argument: whole number between 1 and max, `fallback` when missing. */
export function limitArg(args: ToolArgs, fallback: number, max: number): number {
  return Math.min(max, Math.max(1, Math.round(argNumber(args, "limit") ?? fallback)));
}

/** "showing 8 of 55 listings" / "all 3 listings" — lets the model say whether the list is complete. */
export function countText(shown: number, total: number, noun: string): string {
  return shown < total ? `showing ${shown} of ${total} ${noun}` : `all ${total} ${noun}`;
}

/**
 * A status / type code as the screens show it ("SCHEDULED" → "Scheduled", "IN_PROGRESS" → "In progress"),
 * for list lines and table cells (NEW2): the model repeats these words, never the raw codes. Filter
 * arguments still take codes or these words (parseChoice accepts both).
 */
export function codeLabel(code: string | null | undefined): string {
  return code ? enumCodeLabel(code) : "—";
}

/** Date and time as the screens show it. */
export function whenText(d: Date | null | undefined): string {
  return d ? formatDateTime(d) : "—";
}

const DATE_TIME_WITHOUT_ZONE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?$/;

/**
 * Date-time argument with Malaysia time as the default zone: "2026-12-10T15:00" (or "2026-12-10 15:00")
 * means 3 pm in Malaysia on any server; text with "Z" / "+hh:mm" or any other form is passed on unchanged.
 */
export function malaysiaDateTimeArg(args: ToolArgs, key: string): string | undefined {
  const text = argText(args, key);
  return text && DATE_TIME_WITHOUT_ZONE.test(text) ? `${text.replace(" ", "T")}+08:00` : text;
}

/**
 * Preflight of a status change against a service's status-flow map (the same map the service
 * enforces), so a move the service would refuse is never queued for approval.
 */
export function assertStatusMove(flow: Readonly<Record<string, readonly string[]>>, from: string, to: string, what: string): void {
  if (flow[from]?.includes(to)) return;
  const next = flow[from] ?? [];
  throw new Error(`Cannot change status from ${from} to ${to}: ${next.length ? `a ${from} ${what} can only move to ${next.join(" or ")}` : `a ${from} ${what} cannot change status`}.`);
}

/** Result of a preflight run: every check passed, nothing was written. */
export function preflightPassed(preview?: PreflightTarget): ToolResult {
  return { summary: "Checks passed — nothing was changed yet.", ...(preview ? { preview } : {}) };
}

/** Boolean flag; unlike the routes' Boolean(x), the string "false" stays false. */
export function toFlag(v: unknown): boolean {
  return v === true || v === 1 || (typeof v === "string" && ["true", "1", "yes"].includes(v.trim().toLowerCase()));
}
const LISTING_LINK = /\/property\/([^/?#\s]+)/;

/**
 * Listing by id, slug, a pasted /property/<slug> link or its exact title (ignoring case) — never a
 * fuzzy match. null when nothing matches; several listings with that title → the error lists their slugs.
 */
export async function resolveListing(ref: string): Promise<{ id: string; slug: string; title: string } | null> {
  const pick = { id: true, slug: true, title: true } as const;
  const key = ref.match(LISTING_LINK)?.[1] ?? ref;
  const direct = await db.property.findFirst({ where: { OR: [{ id: key }, { slug: key }] }, select: pick });
  if (direct) return direct;
  const titled = (await db.property.findMany({ where: { title: { contains: ref } }, take: 20, select: pick })).filter((p) => p.title.toLowerCase() === ref.toLowerCase());
  if (titled.length > 1) throw new Error(`"${ref}" is the title of ${titled.length} listings — pass the slug of the one you mean: ${titled.map((p) => p.slug).join("; ")}`);
  return titled[0] ?? null;
}

/** Area / project by id, slug or exact name — writes never act on a fuzzy match. */
export async function resolveArea(ref: string) {
  return db.area.findFirst({ where: { OR: [{ id: ref }, { slug: ref }, { slug: slugify(ref) || ref }, { name: ref }] } });
}

export async function resolveProject(ref: string) {
  return db.project.findFirst({ where: { OR: [{ id: ref }, { slug: ref }, { slug: slugify(ref) || ref }, { name: ref }] } });
}

/** areaId / area arg: undefined = not passed, null = clear, string = an existing area id. */
export async function areaArg(args: ToolArgs): Promise<string | null | undefined> {
  const key = has(args, "areaId") ? "areaId" : has(args, "area") ? "area" : null;
  if (!key) return undefined;
  const ref = textOrNull(args[key]);
  if (!ref) return null;
  const area = await resolveArea(ref);
  if (!area) throw new Error(`Area "${ref}" not found — pass an area id, slug or exact name`);
  return area.id;
}

export const USER_PICK = { id: true, name: true, email: true, role: true, status: true, agentStatus: true } as const;

/** Pick a single fuzzy match (an exact name match wins) or explain the ambiguity. */
export function pickOne<T>(ref: string, matches: T[], nameOf: (m: T) => string, keyOf: (m: T) => string, what: string): T {
  const exact = matches.filter((m) => nameOf(m).toLowerCase() === ref.toLowerCase());
  const pool = exact.length === 1 ? exact : matches;
  if (pool.length === 1) return pool[0];
  if (pool.length === 0) throw new Error(`${what} "${ref}" not found`);
  throw new Error(`"${ref}" matches several — pass the exact one: ${pool.map((m) => `${nameOf(m)} (${keyOf(m)})`).join("; ")}`);
}

export async function resolveUser(ref: string | undefined) {
  if (!ref) throw new Error("id (user id, email or exact name) is required");
  const direct = await db.user.findFirst({ where: { OR: [{ id: ref }, { email: ref.toLowerCase() }] }, select: USER_PICK });
  if (direct) return direct;
  const matches = await db.user.findMany({ where: { name: { contains: ref } }, take: 5, select: USER_PICK });
  return pickOne(ref, matches, (u) => u.name, (u) => u.email, "User");
}

/** AUDIT row in the shape the admin routes write, tagged as an AI-assistant action. */
export function auditAdmin(ctx: ToolContext, action: string, message: string, meta: Record<string, unknown> = {}): Promise<void> {
  return auditLog({ source: "admin", action, message, meta: { ...meta, adminId: ctx.userId, by: ctx.userName, via: "ai_chat" } });
}

/** Same guard as requireVerifiedAgent(): ACTIVE + APPROVED + unexpired LPEPH verification. */
export async function assertActiveAgent(userId: string): Promise<void> {
  const me = await db.user.findUnique({
    where: { id: userId },
    select: { role: true, status: true, agentStatus: true, licenseVerificationStatus: true, licenseVerificationExpiresAt: true },
  });
  if (!me || me.role !== "AGENT" || me.status !== "ACTIVE" || me.agentStatus !== "APPROVED") {
    throw new Error("Agent access required — your agent account is not active and approved");
  }
  if (!isLicenseVerificationActive(me)) {
    throw new Error("LPEPH verification required — verify your registration in Agent Profile");
  }
}

/** Refuse argument names the tool does not know, so a typo never silently drops a value. */
export function rejectUnknownArgs(args: ToolArgs, allowed: readonly string[]): void {
  const unknown = Object.keys(args).filter((k) => args[k] !== undefined && !allowed.includes(k));
  if (unknown.length > 0) throw new ServiceError(`Unknown field(s): ${unknown.join(", ")}. Accepted: ${[...new Set(allowed)].join(", ")}.`, 400, { code: "UNKNOWN_TOOL_ARG" });
}

/** true / false argument via the central strict flag parser; undefined otherwise. */
export function argFlag(args: ToolArgs, key: string): boolean | undefined {
  const parsed = tryParseFlag(args[key]);
  return parsed === null || parsed === undefined ? undefined : parsed;
}

/** AUDIT row with source "ai_chat" for assistant-only actions (no admin route writes the same row). */
export function auditAi(ctx: ToolContext, action: string, message: string, meta: Record<string, unknown> = {}): Promise<void> {
  return auditLog({ source: "ai_chat", action, message, meta: { ...meta, by: ctx.userName, via: "ai_assistant" } });
}
