/**
 * [INPUT]: depends on memory types from ./types; reads no runtime services
 * [OUTPUT]: exports normalizeScope() and memory namespace constants
 * [POS]: permission boundary for src/features/memory; every read/write resolves scope here
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { MemoryAccessLevel, MemoryScope, NormalizedMemoryScope } from "./types";

export const MEMBER_HOME_SEARCH = "MEMBER_HOME_SEARCH";
export const INVESTOR_PORTFOLIO = "INVESTOR_PORTFOLIO";
export const AGENT_WORK = "AGENT_WORK";
export const AGENCY_WORK = "AGENCY_WORK";
export const ADMIN_PERSONAL = "ADMIN_PERSONAL";
export const PLATFORM_WORK = "PLATFORM_WORK";
export const VISITOR_CHAT = "VISITOR_CHAT";

const ACCESS_BY_NAMESPACE: Record<string, MemoryAccessLevel> = {
  [MEMBER_HOME_SEARCH]: "private",
  [INVESTOR_PORTFOLIO]: "private",
  [AGENT_WORK]: "private",
  [AGENCY_WORK]: "agency",
  [ADMIN_PERSONAL]: "admin",
  [PLATFORM_WORK]: "platform",
  [VISITOR_CHAT]: "private",
};

export function normalizeScope(scope: MemoryScope): NormalizedMemoryScope {
  const namespace = scope.namespace.trim();
  if (!namespace) throw new Error("Memory namespace is required");
  if (!scope.scopeId && scope.scopeType !== "PLATFORM_WORK") {
    throw new Error(`scopeId is required for ${scope.scopeType} memory`);
  }
  return {
    ...scope,
    scopeId: scope.scopeId ?? "",
    namespace,
    accessLevel: scope.accessLevel ?? ACCESS_BY_NAMESPACE[namespace] ?? "private",
  };
}

/** Deny-by-default check: caller must match the resolved scope before any lookup. */
export function canAccessScope(caller: { id: string; role: string; agencyId?: string | null }, scope: NormalizedMemoryScope): boolean {
  if (scope.accessLevel === "platform") return caller.role === "ADMIN";
  if (scope.scopeType === "VISITOR") return false;
  if (scope.scopeType === "ADMIN_PERSONAL") return caller.role === "ADMIN" && caller.id === scope.scopeId;
  if (scope.scopeType === "AGENCY") return Boolean(caller.agencyId && caller.agencyId === scope.scopeId);
  if (scope.scopeType === "AGENT") return caller.role === "AGENT" && caller.id === scope.scopeId;
  if (scope.scopeType === "INVESTOR") return caller.id === scope.scopeId && caller.role !== "AGENT";
  return caller.id === scope.scopeId && caller.role !== "AGENT";
}
