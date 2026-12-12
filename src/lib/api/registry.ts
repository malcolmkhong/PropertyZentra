/**
 * Central API registry — the single source of truth for /api/v1/* resources.
 *
 * CONVENTION OVER CONFIGURATION (auto-detect):
 *   Every route under /api/v1/{resource}/* is automatically protected by the
 *   central gate (src/proxy.ts) without any per-route code:
 *     - GET / HEAD          -> requires scope `{resource}:read`
 *     - POST/PUT/PATCH/DEL  -> requires scope `{resource}:write`
 *   Adding a brand-new endpoint (e.g. /api/v1/transactions) therefore needs
 *   ZERO auth code: the gate derives `transactions:read` from the path alone.
 *
 *   Only add an entry to RESOURCE_OVERRIDES when a resource must deviate from
 *   the convention (different scope name, admin-only access, owner-scoped...).
 */

export type ApiAccess = "public" | "owner" | "admin";

export type ApiRule = {
  resource: string;
  /** Who may call this resource at all. "public" = any valid key; "owner" = key
   *  owner only touches own rows (enforced per-endpoint); "admin" = ADMIN keys only. */
  access: ApiAccess;
  readScope: string;
  writeScope: string;
};

/**
 * Deviations from the path-derived convention. Currently empty — every v1
 * resource follows the default. Future examples:
 *   "transactions": { access: "admin" },
 *   "saved-properties": { access: "owner" },
 */
const RESOURCE_OVERRIDES: Record<string, Partial<ApiRule>> = {};

/** Catalog shown in the Admin Console scope picker and the /api/v1 discovery endpoint. */
export const API_SCOPE_CATALOG: { resource: string; description: string }[] = [
  { resource: "properties", description: "Property search, filters and detail records" },
  { resource: "areas", description: "Area directory with median price / yield stats" },
  { resource: "market-data", description: "Market statistics time series (NATIONAL/STATE/AREA/TYPE)" },
  { resource: "news", description: "Published news briefs" },
];

/** Resolve the rule for a request path. Returns null for the /api/v1 root
 *  (public discovery endpoint — no key required). */
export function resolveApiRule(pathname: string): ApiRule | null {
  const rest = pathname.replace(/^\/api\/v1\/?/, "");
  const resource = rest.split("/")[0];
  if (!resource) return null;

  const base: ApiRule = {
    resource,
    access: "public",
    readScope: `${resource}:read`,
    writeScope: `${resource}:write`,
  };
  const override = RESOURCE_OVERRIDES[resource];
  return override ? { ...base, ...override } : base;
}

/** Map an HTTP method to the scope it requires under the given rule. */
export function apiScopeForMethod(method: string, rule: ApiRule): string {
  return method === "GET" || method === "HEAD" ? rule.readScope : rule.writeScope;
}
