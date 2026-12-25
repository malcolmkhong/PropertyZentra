/**
 * [INPUT]: depends on the central validation module for ServiceError, parsers and error mapping
 * [OUTPUT]: re-exports the central validation helpers and exports ServiceActor/actorMeta for admin write services
 * [POS]: legacy migration boundary for service imports; validation logic lives only in src/lib/core/validation.ts
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
export {
  ServiceError,
  isBlank,
  parseChoice,
  parseIntInRange,
  parseNumberInRange,
  parseFlag,
  parseRequiredText,
  toStringList,
  parseNameList,
  serviceErrorBody,
  tryParseFlag,
  tryParseInt,
} from "@/lib/core/validation";

/** Who writes — recorded in the audit rows ("ai_chat" when the AI assistant acted). */
export type ServiceActor = { id: string; name: string; via?: "ai_chat" };

/** Audit meta in the admin routes' shape ({..., by}) plus the actor id and the AI marker. */
export function actorMeta(actor: ServiceActor, meta: Record<string, unknown>): Record<string, unknown> {
  return { ...meta, by: actor.name, adminId: actor.id, ...(actor.via ? { via: actor.via } : {}) };
}
