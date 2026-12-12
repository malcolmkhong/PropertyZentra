/**
 * Page names of the platform's screens — ONE map (client-safe) for every place the assistant names
 * a page: the "Pages" list of the system prompt (so refusals point to the right screen, Q14), the
 * human label of a tool result's link (`linkLabel`, the dock's link chips, F20) and card texts.
 * Labels follow the navigation menus ("Admin → API Keys", "Agent portal → Leads", "My account → Viewings").
 */
import type { CatalogRole } from "@/lib/ai/permission-catalog";

type PageEntry = { path: string; label: string; roles: CatalogRole[] };

const ADMIN: CatalogRole[] = ["ADMIN"];
const AGENT: CatalogRole[] = ["AGENT"];
const MEMBER: CatalogRole[] = ["USER", "AGENT", "ADMIN"];
/** Public pages are listed in the member assistant's prompt only (staff assistants work in their portal). */
const PUBLIC: CatalogRole[] = ["USER"];

export const PAGES: PageEntry[] = [
  { path: "/admin", label: "Admin → Dashboard", roles: ADMIN },
  { path: "/admin/properties", label: "Admin → Properties", roles: ADMIN },
  { path: "/admin/projects", label: "Admin → Projects", roles: ADMIN },
  { path: "/admin/areas", label: "Admin → Areas", roles: ADMIN },
  { path: "/admin/transactions", label: "Admin → Transactions", roles: ADMIN },
  { path: "/admin/market-data", label: "Admin → Market Data", roles: ADMIN },
  { path: "/admin/users", label: "Admin → Users", roles: ADMIN },
  { path: "/admin/agents", label: "Admin → Agents", roles: ADMIN },
  { path: "/admin/enquiries", label: "Admin → Enquiries (and viewings)", roles: ADMIN },
  { path: "/admin/blog", label: "Admin → Blog", roles: ADMIN },
  { path: "/admin/news", label: "Admin → News", roles: ADMIN },
  { path: "/admin/ai", label: "Admin → AI Overview", roles: ADMIN },
  { path: "/admin/copilots", label: "Admin → Copilot", roles: ADMIN },
  { path: "/admin/assistants", label: "Admin → Assistants", roles: ADMIN },
  { path: "/admin/sources", label: "Admin → Research Sources", roles: ADMIN },
  { path: "/admin/workflows", label: "Admin → Workflows", roles: ADMIN },
  { path: "/admin/approvals", label: "Admin → Approval Center", roles: ADMIN },
  { path: "/admin/credits", label: "Admin → Credits & Billing", roles: ADMIN },
  { path: "/admin/api-keys", label: "Admin → API Keys", roles: ADMIN },
  { path: "/admin/logs", label: "Admin → System Logs", roles: ADMIN },
  { path: "/admin/permissions", label: "Admin → Permissions", roles: ADMIN },
  { path: "/admin/settings", label: "Admin → Settings", roles: ADMIN },
  { path: "/agent", label: "Agent portal → Dashboard", roles: AGENT },
  { path: "/agent/listings", label: "Agent portal → My listings", roles: AGENT },
  { path: "/agent/leads", label: "Agent portal → Leads", roles: AGENT },
  { path: "/agent/enquiries", label: "Agent portal → Enquiries", roles: AGENT },
  { path: "/agent/appointments", label: "Agent portal → Viewings", roles: AGENT },
  { path: "/agent/performance", label: "Agent portal → Performance", roles: AGENT },
  { path: "/agent/profile", label: "Agent portal → Profile", roles: AGENT },
  { path: "/agent/notifications", label: "Agent portal → Notifications", roles: AGENT },
  { path: "/account", label: "My account → Profile", roles: MEMBER },
  { path: "/account/saved-properties", label: "My account → Saved listings", roles: MEMBER },
  { path: "/account/saved-searches", label: "My account → Saved searches", roles: MEMBER },
  { path: "/account/alerts", label: "My account → Alerts", roles: MEMBER },
  { path: "/account/enquiries", label: "My account → Enquiries", roles: MEMBER },
  { path: "/account/viewings", label: "My account → Viewings", roles: MEMBER },
  { path: "/account/notifications", label: "My account → Notifications", roles: MEMBER },
  { path: "/account/credits", label: "My account → AI credits", roles: MEMBER },
  { path: "/account/agent-application", label: "My account → Become an agent", roles: ["USER"] },
  { path: "/properties", label: "Property search", roles: PUBLIC },
  { path: "/projects", label: "New projects", roles: PUBLIC },
  { path: "/areas", label: "Area guides", roles: PUBLIC },
  { path: "/market-intelligence", label: "Market intelligence", roles: PUBLIC },
  { path: "/home-loan", label: "Home loan rates", roles: PUBLIC },
  { path: "/banking", label: "Banks", roles: PUBLIC },
  { path: "/compare", label: "Compare listings", roles: PUBLIC },
  { path: "/blog", label: "Blog", roles: PUBLIC },
  { path: "/news", label: "News", roles: PUBLIC },
];

/** Sections of Admin → Settings that refusals point to. */
export const SETTINGS_SECTIONS = {
  aiProvider: "Admin → Settings → AI provider",
  aiPermissions: "Admin → Settings → AI permissions",
  credits: "Admin → Settings → Credits & payments",
  dangerZone: "Admin → Settings → Danger zone",
} as const;

/** Name of a page of the map (the path itself when it is not in the map). */
export function pageLabel(path: string): string {
  return PAGES.find((page) => page.path === path)?.label ?? path;
}

/** Where a member deletes their own alerts, saved searches or saved listings. */
export const OWN_ALERT_PAGES = `${pageLabel("/account/alerts")}, ${pageLabel("/account/saved-searches")} or ${pageLabel("/account/saved-properties")}`;

/** Detail pages: "/property/<slug>" → "Listing page". */
const DETAIL_PAGES: [RegExp, string][] = [
  [/^\/property\/[^/]+$/, "Listing page"],
  [/^\/projects\/[^/]+$/, "Project page"],
  [/^\/areas\/[^/]+$/, "Area guide"],
  [/^\/blog\/[^/]+$/, "Blog post"],
  [/^\/news\/[^/]+$/, "News article"],
  [/^\/agent\/listings\/[^/]+\/edit$/, "Agent portal → Edit listing"],
];

/** Human name of a page path ("/agent/leads" → "Agent portal → Leads"); null when it is not a known page. */
export function pageLabelFor(link: string | null | undefined): string | null {
  if (!link) return null;
  const path = link.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  const known = PAGES.find((page) => page.path === path);
  if (known) return known.label;
  return DETAIL_PAGES.find(([pattern]) => pattern.test(path))?.[1] ?? null;
}

/**
 * The pages a role can open, grouped compactly for the system prompt: "Admin → Properties /admin/properties,
 * Projects /admin/projects; …". Public pages have no group: they are listed under a heading that is
 * not part of their name ("Home loan rates", never "Site → Home loan rates" — NEW4).
 */
export function pagesForRole(role: CatalogRole): string {
  const groups = new Map<string, string[]>();
  const plain: string[] = [];
  for (const page of PAGES.filter((entry) => entry.roles.includes(role))) {
    if (!page.label.includes(" → ")) {
      plain.push(`${page.label} ${page.path}`);
      continue;
    }
    const [group, name] = page.label.split(" → ");
    groups.set(group, [...(groups.get(group) ?? []), `${name} ${page.path}`]);
  }
  const grouped = [...groups.entries()].map(([group, pages]) => `${group} → ${pages.join(", ")}`);
  return [...grouped, ...(plain.length ? [`public pages, named without a group: ${plain.join(", ")}`] : [])].join("; ");
}
