/**
 * Small building blocks shared by the admin write services (workflows, copilots, research sources):
 * the error type the routes translate into an HTTP status, the audit actor, and strict parsers
 * that reject a bad value with a clear message instead of silently defaulting it.
 */
import { invalidChoiceMessage, matchChoice } from "@/lib/property/server/listing-fields";

/** A refused write; message is safe to show, status is the HTTP status the routes answer with. */
export class ServiceError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

/** Who writes — recorded in the audit rows ("ai_chat" when the AI assistant acted). */
export type ServiceActor = { id: string; name: string; via?: "ai_chat" };

/** Audit meta in the admin routes' shape ({..., by}) plus the actor id and the AI marker. */
export function actorMeta(actor: ServiceActor, meta: Record<string, unknown>): Record<string, unknown> {
  return { ...meta, by: actor.name, adminId: actor.id, ...(actor.via ? { via: actor.via } : {}) };
}

/** True for null / undefined / blank string — "not given". */
export function isBlank(v: unknown): boolean {
  return v === null || v === undefined || (typeof v === "string" && v.trim() === "");
}

/** Choice field: stored code or everyday spelling ("paused", "semi detached"); null when blank; throws on anything else. */
export function parseChoice(raw: unknown, allowed: readonly string[], label: string, synonyms: Record<string, string> = {}): string | null {
  if (isBlank(raw)) return null;
  const hit = matchChoice(raw, allowed, synonyms);
  if (!hit) throw new ServiceError(invalidChoiceMessage(label, raw, allowed));
  return hit;
}

/** Whole number within [min, max]; null when blank; throws when not a whole number or out of range. */
export function parseIntInRange(raw: unknown, min: number, max: number, label: string): number | null {
  if (isBlank(raw)) return null;
  const parsed = typeof raw === "number" ? raw : Number(String(raw).trim());
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) throw new ServiceError(`${label} must be a whole number between ${min} and ${max}`);
  return parsed;
}

/** Number within [min, max]; null when blank; throws otherwise. */
export function parseNumberInRange(raw: unknown, min: number, max: number, label: string): number | null {
  if (isBlank(raw)) return null;
  const parsed = typeof raw === "number" ? raw : Number(String(raw).trim());
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) throw new ServiceError(`${label} must be a number between ${min} and ${max}`);
  return parsed;
}

/** Yes / no flag; null when blank; the string "false" stays false; anything else is refused. */
export function parseFlag(raw: unknown, label: string): boolean | null {
  if (isBlank(raw)) return null;
  if (raw === true || raw === 1) return true;
  if (raw === false || raw === 0) return false;
  const text = String(raw).trim().toLowerCase();
  if (["true", "1", "yes", "on"].includes(text)) return true;
  if (["false", "0", "no", "off"].includes(text)) return false;
  throw new ServiceError(`${label} must be true or false`);
}

/** Array or comma-separated string → trimmed non-empty strings (anything else → []). Never throws. */
export function toStringList(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((x) => String(x).trim()).filter(Boolean);
  if (typeof raw === "string") return raw.split(",").map((x) => x.trim()).filter(Boolean);
  return [];
}

/** String list from an array or a comma-separated string; duplicates removed; throws on anything else. */
export function parseNameList(raw: unknown, label: string): string[] {
  if (isBlank(raw)) return [];
  const list = Array.isArray(raw) ? raw.map((x) => String(x).trim()) : typeof raw === "string" ? raw.split(",").map((x) => x.trim()) : null;
  if (!list) throw new ServiceError(`${label} must be a list of names`);
  return [...new Set(list.filter(Boolean))];
}

/** Translate a refused write into the routes' JSON error shape; null for unexpected errors (the route answers 500). */
export function serviceErrorBody(e: unknown): { body: { error: string }; status: number } | null {
  return e instanceof ServiceError ? { body: { error: e.message }, status: e.status } : null;
}
