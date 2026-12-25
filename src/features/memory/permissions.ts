/**
 * [INPUT]: depends on memory types from ./types; reads no runtime services
 * [OUTPUT]: exports namespace constants, normalizeScope(), canAccessScope(), activeAgencyId(), canWriteAgencyMemory(), agencyContextFromCaller() and member scope resolution
 * [POS]: permission boundary for src/features/memory; every read/write resolves scope here. Agency scope comes only from a resolved AgencyMembership, never from free-text User.agency or the browser.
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

/** Namespaces a signed-in user may manage from the account area; server-derived scopes still gate each role. */
export const MEMBER_MANAGED_NAMESPACES = [MEMBER_HOME_SEARCH, INVESTOR_PORTFOLIO, AGENT_WORK, AGENCY_WORK, ADMIN_PERSONAL] as const;

export type MemberMemoryCaller = {
  id: string;
  role: "USER" | "AGENT" | "ADMIN" | "INVESTOR";
  agencyId?: string | null;
  agencyName?: string | null;
  agencySharingEnabled?: boolean;
  canShareAgencyMemory?: boolean;
};

export type AgencyContext = {
  agencyId: string;
  agencyName: string;
  sharingEnabled: boolean;
  canShareMemory: boolean;
};

/** The agency scope is usable only by an AGENT with a resolved membership and admin-enabled sharing. */
export function activeAgencyId(caller: { role: string; agencyId?: string | null; agencySharingEnabled?: boolean }): string {
  if (caller.role !== "AGENT") return "";
  if (!caller.agencyId || caller.agencySharingEnabled !== true) return "";
  return caller.agencyId;
}

export function canWriteAgencyMemory(caller: MemberMemoryCaller): boolean {
  return Boolean(activeAgencyId(caller) && caller.canShareAgencyMemory === true);
}

export function agencyContextFromCaller(caller: MemberMemoryCaller): AgencyContext | null {
  if (!caller.agencyId) return null;
  return {
    agencyId: caller.agencyId,
    agencyName: caller.agencyName ?? caller.agencyId,
    sharingEnabled: caller.role === "AGENT" && caller.agencySharingEnabled === true,
    canShareMemory: caller.role === "AGENT" && caller.canShareAgencyMemory === true,
  };
}

/** Resolve a member scope from server-side account data. Client never chooses scope or owner. */
export function memberMemoryScopes(caller: MemberMemoryCaller): MemoryScope[] {
  const scopes: MemoryScope[] = [
    { scopeType: "MEMBER", scopeId: caller.id, assistant: "MEMBER", namespace: MEMBER_HOME_SEARCH, accessLevel: "private" },
  ];
  if ((caller.role as string) === "INVESTOR") {
    scopes.push({ scopeType: "INVESTOR", scopeId: caller.id, assistant: "MEMBER", namespace: INVESTOR_PORTFOLIO, accessLevel: "private" });
  }
  if (caller.role === "AGENT" || caller.role === "ADMIN") {
    scopes.push({ scopeType: "AGENT", scopeId: caller.id, assistant: "AGENT", namespace: AGENT_WORK, accessLevel: "private" });
  }
  const agency = activeAgencyId(caller);
  if (agency) {
    scopes.push({ scopeType: "AGENCY", scopeId: agency, assistant: "AGENT", namespace: AGENCY_WORK, accessLevel: "agency" });
  }
  if (caller.role === "ADMIN") {
    scopes.push({ scopeType: "ADMIN_PERSONAL", scopeId: caller.id, assistant: "ADMIN", namespace: ADMIN_PERSONAL, accessLevel: "admin" });
  }
  return scopes;
}

/** Find the one server-derived scope matching a namespace, or return null for a forbidden target. */
export function memberScopeFor(caller: MemberMemoryCaller, namespace: string): MemoryScope | null {
  if (!MEMBER_MANAGED_NAMESPACES.includes(namespace as (typeof MEMBER_MANAGED_NAMESPACES)[number])) return null;
  return memberMemoryScopes(caller).find((scope) => scope.namespace === namespace) ?? null;
}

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
export function canAccessScope(caller: { id: string; role: string; agencyId?: string | null; agencySharingEnabled?: boolean }, scope: NormalizedMemoryScope): boolean {
  const agency = activeAgencyId(caller);
  if (scope.accessLevel === "platform") return caller.role === "ADMIN";
  if (scope.scopeType === "VISITOR") return false;
  if (scope.scopeType === "ADMIN_PERSONAL") return caller.role === "ADMIN" && caller.id === scope.scopeId;
  if (scope.scopeType === "AGENCY") return caller.role === "AGENT" && Boolean(agency && agency === scope.scopeId);
  if (scope.scopeType === "AGENT") return caller.role === "AGENT" && caller.id === scope.scopeId;
  if (scope.scopeType === "INVESTOR") return (caller.role as string) === "INVESTOR" && caller.id === scope.scopeId;
  return caller.id === scope.scopeId && (scope.scopeType === "MEMBER" || caller.role !== "AGENT");
}
