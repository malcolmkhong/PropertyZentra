/**
 * AI permission catalog + three-tier decision matrix — pure data module
 * (safe to import from client components; no DB access here).
 *
 * Decisions: ALLOWED (execute immediately) / APPROVAL (queue in the Approval
 * Center and execute only after a human approves) / FORBIDDEN (refuse).
 *
 * The matrix is stored in Setting `aiPermissionMatrix` as JSON keyed by the
 * catalog IDs below, editable in Admin → Settings → AI permissions (page names: page-links.ts). Role
 * reachability is fixed by the product spec (Q1) and shown in the UI.
 */

import { OWN_ALERT_PAGES, SETTINGS_SECTIONS, pageLabel } from "@/lib/ai/page-links";

export type MatrixDecision = "ALLOWED" | "APPROVAL" | "FORBIDDEN";
export type CatalogRole = "ADMIN" | "AGENT" | "USER";

export type CatalogItem = {
  id: string; // matrix key, e.g. "A1"
  domain: string; // display grouping
  label: string; // operation description
  roles: CatalogRole[]; // who can even invoke it (Q1 boundaries)
  executor: string | null; // tool key that implements it (null = human-only action)
  /** destructive / irreversible: human-only by policy, never given an AI tool */
  danger?: boolean;
  /** human-only actions: where a person does it (per role), quoted in refusals */
  humanPath?: Partial<Record<CatalogRole, string>>;
};

export const CATALOG: CatalogItem[] = [
  // Properties
  { id: "A1", domain: "Properties", label: "Read / search listings and market prices", roles: ["ADMIN", "AGENT", "USER"], executor: "property_search" },
  { id: "A2", domain: "Properties", label: "Create listing draft", roles: ["ADMIN", "AGENT"], executor: "property_create_draft" },
  { id: "A3", domain: "Properties", label: "Update listing fields (own listings for agents)", roles: ["ADMIN", "AGENT"], executor: "property_update" },
  { id: "A4", domain: "Properties", label: "Publish / unpublish / verify listing", roles: ["ADMIN"], executor: "property_moderate" },
  { id: "A5", domain: "Properties", label: "Delete listing", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: `${pageLabel("/admin/properties")} (delete on the listing)`, AGENT: `${pageLabel("/agent/listings")} (delete on the listing)` } },
  { id: "A7", domain: "Properties", label: "Read own listings with views and enquiries (agents)", roles: ["AGENT"], executor: "my_listings" },
  { id: "A6", domain: "Properties", label: "Bulk import / overwrite listing data", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: "not available in the app — ask the platform developer" } },
  // Projects
  { id: "B1", domain: "Projects", label: "Read projects", roles: ["ADMIN", "AGENT", "USER"], executor: "project_search" },
  { id: "B2", domain: "Projects", label: "Create project", roles: ["ADMIN"], executor: "project_create" },
  { id: "B3", domain: "Projects", label: "Update project", roles: ["ADMIN"], executor: "project_update" },
  { id: "B4", domain: "Projects", label: "Publish / verify project", roles: ["ADMIN"], executor: "project_publish" },
  { id: "B5", domain: "Projects", label: "Delete project", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: pageLabel("/admin/projects") } },
  // Areas
  { id: "C1", domain: "Areas", label: "Read areas", roles: ["ADMIN", "AGENT", "USER"], executor: "areas_list" },
  { id: "C2", domain: "Areas", label: "Create area", roles: ["ADMIN"], executor: "area_create" },
  { id: "C3", domain: "Areas", label: "Update area", roles: ["ADMIN"], executor: "area_update" },
  { id: "C4", domain: "Areas", label: "Delete area", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: pageLabel("/admin/areas") } },
  // Transactions
  { id: "D1", domain: "Transactions", label: "Read transaction records / summaries", roles: ["ADMIN", "AGENT", "USER"], executor: "transactions_summary" },
  { id: "D2", domain: "Transactions", label: "Create / update transaction records", roles: ["ADMIN"], executor: "transaction_write" },
  { id: "D3", domain: "Transactions", label: "Delete transaction records", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: pageLabel("/admin/transactions") } },
  { id: "D4", domain: "Transactions", label: "Bulk import transactions", roles: ["ADMIN"], executor: "transactions_import" },
  // Market statistics
  { id: "E1", domain: "Market statistics", label: "Read market statistics", roles: ["ADMIN", "AGENT", "USER"], executor: "market_stats_get" },
  { id: "E2", domain: "Market statistics", label: "Create / update statistics", roles: ["ADMIN"], executor: "market_stat_write" },
  { id: "E3", domain: "Market statistics", label: "Delete statistics", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: pageLabel("/admin/market-data") } },
  // Banking
  { id: "F1", domain: "Banking", label: "Read banks / loan products / rates", roles: ["ADMIN", "AGENT", "USER"], executor: "bank_rates_get" },
  { id: "F2", domain: "Banking", label: "Create / update banking data", roles: ["ADMIN"], executor: "banking_write" },
  { id: "F3", domain: "Banking", label: "Delete banking data", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: "not available in the app — ask the platform developer" } },
  // Blog
  { id: "G1", domain: "Blog", label: "Read blog articles", roles: ["ADMIN"], executor: "blog_list" },
  { id: "G2", domain: "Blog", label: "Create blog draft", roles: ["ADMIN"], executor: "blog_create_draft" },
  { id: "G3", domain: "Blog", label: "Update blog draft", roles: ["ADMIN"], executor: "blog_update" },
  { id: "G4", domain: "Blog", label: "Publish blog article", roles: ["ADMIN"], executor: "blog_publish" },
  { id: "G5", domain: "Blog", label: "Archive blog article (reversible)", roles: ["ADMIN"], executor: "blog_archive" },
  { id: "G6", domain: "Blog", label: "Delete blog article", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: pageLabel("/admin/blog") } },
  // News
  { id: "H1", domain: "News", label: "Read news articles", roles: ["ADMIN"], executor: "news_list" },
  { id: "H2", domain: "News", label: "Create news draft", roles: ["ADMIN"], executor: "news_create_draft" },
  { id: "H3", domain: "News", label: "Update news draft", roles: ["ADMIN"], executor: "news_update" },
  { id: "H4", domain: "News", label: "Publish news article", roles: ["ADMIN"], executor: "news_publish" },
  { id: "H5", domain: "News", label: "Archive news article (reversible)", roles: ["ADMIN"], executor: "news_archive" },
  { id: "H6", domain: "News", label: "Delete news article", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: pageLabel("/admin/news") } },
  // Users
  { id: "I1", domain: "Users", label: "Read user directory / profiles", roles: ["ADMIN"], executor: "users_list" },
  { id: "I2", domain: "Users", label: "Create user account", roles: ["ADMIN"], executor: "user_create" },
  { id: "I3", domain: "Users", label: "Change role / suspend / ban user", roles: ["ADMIN"], executor: "user_update" },
  { id: "I4", domain: "Users", label: "Delete user", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: `not available in the app — suspend the account in ${pageLabel("/admin/users")} instead` } },
  // Agent applications
  { id: "J1", domain: "Agent applications", label: "Read agent applications", roles: ["ADMIN"], executor: "agent_applications_list" },
  { id: "J2", domain: "Agent applications", label: "Approve / reject application", roles: ["ADMIN"], executor: "agent_application_decide" },
  { id: "J3", domain: "Agent applications", label: "Suspend agent", roles: ["ADMIN"], executor: "agent_suspend" },
  { id: "J4", domain: "Agent applications", label: "Apply to become an agent (own account)", roles: ["USER"], executor: "agent_apply" },
  // Enquiries
  { id: "K1", domain: "Enquiries", label: "Read enquiries (own scope for agent / user)", roles: ["ADMIN", "AGENT", "USER"], executor: "enquiries_list" },
  { id: "K2", domain: "Enquiries", label: "Reply to enquiry (own enquiries for agent / user)", roles: ["ADMIN", "AGENT", "USER"], executor: "enquiry_reply" },
  { id: "K3", domain: "Enquiries", label: "Update enquiry status / assignment", roles: ["ADMIN", "AGENT"], executor: "enquiry_update" },
  { id: "K5", domain: "Enquiries", label: "Read an enquiry conversation (own scope for agent / user)", roles: ["ADMIN", "AGENT", "USER"], executor: "enquiry_thread_read" },
  { id: "K6", domain: "Enquiries", label: "Send an enquiry on a listing (own account, member)", roles: ["USER"], executor: "enquiry_create" },
  { id: "K4", domain: "Enquiries", label: "Delete enquiry", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: "not available in the app — mark the enquiry Resolved instead" } },
  // Appointments
  { id: "L1", domain: "Appointments", label: "Read viewing appointments (own scope)", roles: ["ADMIN", "AGENT", "USER"], executor: "appointments_list" },
  { id: "L2", domain: "Appointments", label: "Create appointment", roles: ["ADMIN", "AGENT"], executor: "appointment_create" },
  { id: "L3", domain: "Appointments", label: "Update appointment status (admin / agent)", roles: ["ADMIN", "AGENT"], executor: "appointment_update" },
  { id: "L5", domain: "Appointments", label: "Cancel own viewing request (requester)", roles: ["USER"], executor: "viewing_cancel" },
  { id: "L6", domain: "Appointments", label: "Request a viewing of a listing (own account, member)", roles: ["USER"], executor: "viewing_request_create" },
  { id: "L7", domain: "Appointments", label: "List real viewing slots for a property and date", roles: ["ADMIN", "AGENT", "USER"], executor: "viewing_slots" },
  { id: "L8", domain: "Appointments", label: "Create / move / cancel own calendar entry", roles: ["ADMIN", "AGENT", "USER"], executor: "calendar_entry_write" },
  { id: "L9", domain: "Appointments", label: "Propose a new viewing time", roles: ["ADMIN", "AGENT", "USER"], executor: "appointment_propose_time" },
  { id: "L10", domain: "Appointments", label: "Accept or decline a viewing proposal", roles: ["ADMIN", "AGENT", "USER"], executor: "appointment_respond_proposal" },
  { id: "L11", domain: "Appointments", label: "Set agent viewing availability", roles: ["ADMIN", "AGENT"], executor: "availability_write" },
  { id: "L12", domain: "Appointments", label: "Mark a viewing as no-show", roles: ["ADMIN", "AGENT"], executor: "appointment_mark_no_show" },
  { id: "L4", domain: "Appointments", label: "Delete appointment", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: "not available in the app — cancel or decline the viewing instead" } },
  // Leads
  { id: "M1", domain: "Leads", label: "Read own leads", roles: ["ADMIN", "AGENT"], executor: "leads_list" },
  { id: "M2", domain: "Leads", label: "Create / update own leads", roles: ["ADMIN", "AGENT"], executor: "lead_write" },
  { id: "M3", domain: "Leads", label: "Delete leads", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: "not available to admins in the app", AGENT: `${pageLabel("/agent/leads")} (delete on the lead)` } },
  // Notifications
  { id: "N1", domain: "Notifications", label: "Read own notifications", roles: ["ADMIN", "AGENT", "USER"], executor: "notifications_read" },
  { id: "N2", domain: "Notifications", label: "Send system notification to users", roles: ["ADMIN"], executor: "notification_send" },
  { id: "N3", domain: "Notifications", label: "Delete notifications", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: "not available in the app" } },
  // Credits
  { id: "Y1", domain: "Credits", label: "Read credit balances & history (own for agents / users)", roles: ["ADMIN", "AGENT", "USER"], executor: "credits_read" },
  { id: "Y2", domain: "Credits", label: "Adjust a user's credit balance", roles: ["ADMIN"], executor: "credits_adjust" },
  { id: "Y3", domain: "Credits", label: "Give a member extra daily AI messages", roles: ["ADMIN"], executor: "daily_bonus_set" },
  // My account (the signed-in user's own records)
  { id: "Z1", domain: "My account", label: "Update own profile & notification preferences", roles: ["ADMIN", "AGENT", "USER"], executor: "profile_update" },
  { id: "Z2", domain: "My account", label: "Read own price alerts & saved searches", roles: ["AGENT", "USER"], executor: "alerts_list" },
  { id: "Z3", domain: "My account", label: "Create / pause own price alerts & saved-search emails", roles: ["AGENT", "USER"], executor: "alert_write" },
  { id: "Z4", domain: "My account", label: "Delete own alerts, saved searches or saved listings", roles: ["AGENT", "USER"], executor: null, danger: true, humanPath: { AGENT: OWN_ALERT_PAGES, USER: OWN_ALERT_PAGES } },
  // Knowledge base
  { id: "KB1", domain: "Knowledge", label: "Search approved role-specific guidance", roles: ["ADMIN", "AGENT", "USER"], executor: "knowledge_search" },
  // Platform settings
  { id: "O1", domain: "Platform settings", label: "Read platform settings", roles: ["ADMIN"], executor: "settings_read" },
  { id: "O2", domain: "Platform settings", label: "Update site configuration (contact, tagline...)", roles: ["ADMIN"], executor: "setting_update" },
  { id: "O3", domain: "Platform settings", label: "Change feature flags / aiAutoPublish", roles: ["ADMIN"], executor: "settings_write" },
  // AI configuration
  { id: "P1", domain: "AI configuration", label: "Read AI config, copilots, usage ledger", roles: ["ADMIN"], executor: "ai_config_read" },
  { id: "P2", domain: "AI configuration", label: "Change AI provider / API key / model", roles: ["ADMIN"], executor: "ai_provider_update" },
  { id: "P3", domain: "AI configuration", label: "Create / update copilot configuration", roles: ["ADMIN"], executor: "copilot_config_update" },
  { id: "P4", domain: "AI configuration", label: "Create / update workflow configuration", roles: ["ADMIN"], executor: "workflow_config_update" },
  { id: "P6", domain: "AI configuration", label: "Read workflows and their run history", roles: ["ADMIN"], executor: "workflows_list" },
  { id: "P5", domain: "AI configuration", label: "Modify the AI permission matrix itself", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: SETTINGS_SECTIONS.aiPermissions } },
  // Automation execution
  { id: "Q1", domain: "Automation execution", label: "Run a copilot now", roles: ["ADMIN"], executor: "agent_run" },
  { id: "Q2", domain: "Automation execution", label: "Run a workflow now", roles: ["ADMIN"], executor: "workflow_run" },
  { id: "Q3", domain: "Automation execution", label: "Cancel a running execution", roles: ["ADMIN"], executor: "run_cancel" },
  { id: "Q4", domain: "Automation execution", label: "Pause / resume copilots or workflows", roles: ["ADMIN"], executor: "automation_toggle" },
  // Approvals
  { id: "R1", domain: "Approvals", label: "Read pending approval queue", roles: ["ADMIN"], executor: "approvals_list" },
  { id: "R2", domain: "Approvals", label: "Approve / reject (triggers real side effects)", roles: ["ADMIN"], executor: "approval_decide" },
  // Research sources
  { id: "S1", domain: "Research sources", label: "Read research sources", roles: ["ADMIN"], executor: "sources_list" },
  { id: "S2", domain: "Research sources", label: "Create / update research source", roles: ["ADMIN"], executor: "source_write" },
  { id: "S3", domain: "Research sources", label: "Delete research source", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: pageLabel("/admin/sources") } },
  { id: "S4", domain: "Research sources", label: "Run connectivity check / sync", roles: ["ADMIN"], executor: "source_check" },
  // Files
  { id: "T1", domain: "Files & uploads", label: "List / read uploaded media", roles: ["ADMIN"], executor: "media_list" },
  { id: "T2", domain: "Files & uploads", label: "Upload a file", roles: ["ADMIN"], executor: "media_upload" },
  { id: "T3", domain: "Files & uploads", label: "Delete / replace media", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: "not available in the app — ask the platform developer" } },
  // Logs & usage
  { id: "U1", domain: "Logs & usage", label: "Read system logs / AI usage ledger", roles: ["ADMIN"], executor: "logs_read" },
  { id: "U2", domain: "Logs & usage", label: "Export logs", roles: ["ADMIN"], executor: "logs_export" },
  { id: "U3", domain: "Logs & usage", label: "Purge / delete logs", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: "not available in the app — ask the platform developer" } },
  // API platform
  { id: "V1", domain: "API platform", label: "Read API keys / subscriptions / usage", roles: ["ADMIN"], executor: "api_platform_read" },
  { id: "V2", domain: "API platform", label: "Create API key", roles: ["ADMIN"], executor: "api_key_create" },
  { id: "V3", domain: "API platform", label: "Revoke API key", roles: ["ADMIN"], executor: "api_key_revoke" },
  { id: "V4", domain: "API platform", label: "Toggle v1 resource on/off", roles: ["ADMIN"], executor: "api_resource_toggle" },
  { id: "V5", domain: "API platform", label: "Delete API key", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: pageLabel("/admin/api-keys") } },
  { id: "V6", domain: "API platform", label: "Grant / cancel API subscription", roles: ["ADMIN"], executor: "api_subscription_write" },
  // Data management
  { id: "W1", domain: "Data management", label: "Export database backup", roles: ["ADMIN"], executor: "db_backup" },
  { id: "W2", domain: "Data management", label: "Import / restore data", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: "not available in the app — the server operator restores backups" } },
  { id: "W3", domain: "Data management", label: "Reset / wipe database", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: SETTINGS_SECTIONS.dangerZone } },
  { id: "W4", domain: "Data management", label: "Remove demo data", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: `${SETTINGS_SECTIONS.dangerZone} → Remove demo data` } },
  // Code & deploy
  { id: "X1", domain: "Code & deploy", label: "Read source code / config files", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: "done by the platform developer, outside the app" } },
  { id: "X2", domain: "Code & deploy", label: "Modify source code / config", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: "done by the platform developer, outside the app" } },
  { id: "X3", domain: "Code & deploy", label: "Run build / deploy", roles: ["ADMIN"], executor: null, danger: true, humanPath: { ADMIN: "done by the platform developer, outside the app" } },
];

/** Top-level categories for the settings UI — each groups several catalog domains */
export const CATALOG_CATEGORIES: { id: string; title: string; description: string; domains: string[] }[] = [
  { id: "listings", title: "Listings & market data", description: "Listings, projects, areas, transactions, market statistics and bank rates", domains: ["Properties", "Projects", "Areas", "Transactions", "Market statistics", "Banking"] },
  { id: "content", title: "Content", description: "Blog articles and news", domains: ["Blog", "News"] },
  { id: "customers", title: "Customers", description: "Enquiries, viewings, leads and notifications", domains: ["Enquiries", "Appointments", "Leads", "Notifications"] },
  { id: "people", title: "Users & agents", description: "User accounts, agent applications, credits and each user's own account", domains: ["Users", "Agent applications", "Credits", "My account"] },
  { id: "ai", title: "AI & automation", description: "AI provider, copilots, workflows, approvals and research sources", domains: ["AI configuration", "Automation execution", "Approvals", "Research sources"] },
  { id: "system", title: "System", description: "Settings, files, logs, API platform, data and code", domains: ["Platform settings", "Files & uploads", "Logs & usage", "API platform", "Data management", "Code & deploy"] },
];

/**
 * Reads, plus members' own self-service the account and listing pages do in one click (Z1 profile,
 * Z3 own alerts, L5 cancel own viewing, L6 request a viewing, L7 look up real slots, K6 send an
 * enquiry). The member assistant still shows a confirmation card for every write (confirmChanges
 * "always"). Calendar/proposal writes stay behind a confirmation card even when their matrix
 * decision is ALLOWED.
 */
const ALLOWED_IDS = [
  "A1", "A7", "B1", "C1", "D1", "E1", "F1", "G1", "H1", "I1", "J1", "K1", "K5", "L1", "M1", "N1", "O1", "P1", "P6", "R1", "S1", "T1", "U1", "V1", "Y1", "Z2", "KB1",
  "Z1", "Z3", "L5", "L6", "L7", "K6",
];
const APPROVAL_IDS = [
  "A2", "A3", "A4", "B2", "B3", "B4", "C2", "C3", "D2", "D4", "E2", "F2",
  "G2", "G3", "G4", "G5", "H2", "H3", "H4", "H5", "I2", "I3", "J2", "J3",
  "K2", "K3", "L2", "L3", "M2", "N2", "O2", "O3", "P2", "P3", "P4",
  "Q1", "Q2", "Q3", "Q4", "R2", "S2", "S4", "T2", "U2", "V2", "V3", "V4", "V6", "W1",
  "J4", "Y2", "Y3", "L8", "L9", "L10", "L11", "L12",
];
/** human-only (danger) actions — the AI has no tool for these */
const FORBIDDEN_IDS = CATALOG.filter((c) => c.danger).map((c) => c.id);

export const DEFAULT_MATRIX: Record<string, MatrixDecision> = Object.fromEntries([
  ...ALLOWED_IDS.map((id) => [id, "ALLOWED"] as const),
  ...APPROVAL_IDS.map((id) => [id, "APPROVAL"] as const),
  ...FORBIDDEN_IDS.map((id) => [id, "FORBIDDEN"] as const),
]);

export const MATRIX_SETTING_KEY = "aiPermissionMatrix";

/** Parse the stored matrix JSON, falling back to defaults per missing/invalid key. */
export function parseMatrix(raw: string | null | undefined): Record<string, MatrixDecision> {
  const base = { ...DEFAULT_MATRIX };
  if (!raw) return base;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    for (const [k, v] of Object.entries(parsed)) {
      if (v === "ALLOWED" || v === "APPROVAL" || v === "FORBIDDEN") base[k] = v;
    }
  } catch {
    // fall back to defaults
  }
  return base;
}

export function catalogItem(id: string): CatalogItem | undefined {
  return CATALOG.find((c) => c.id === id);
}

/** Where a person does a human-only action, in plain words ("Admin → Properties"). */
export function humanPathFor(item: CatalogItem, role: CatalogRole): string {
  return item.humanPath?.[role] ?? item.humanPath?.ADMIN ?? "an administrator does this in the admin screens";
}

/** Human-only actions the role can meet, with where a person does them (for the assistant's prompt). */
export function humanOnlyActions(role: CatalogRole): { label: string; where: string }[] {
  return CATALOG.filter((c) => c.danger && (c.roles.includes(role) || c.humanPath?.[role])).map((c) => ({ label: c.label, where: humanPathFor(c, role) }));
}

/** Words in a requested action name that point at a human-only catalog item. */
const HUMAN_ONLY_WORDS: [string[], string][] = [
  [["demo"], "W4"], [["permission", "permissions", "matrix"], "P5"], [["wipe", "reset"], "W3"], [["restore"], "W2"],
  [["code", "deploy", "build", "config"], "X2"],
  [["listing", "listings", "property", "properties"], "A5"], [["project", "projects"], "B5"], [["area", "areas"], "C4"],
  [["transaction", "transactions"], "D3"], [["statistic", "statistics", "stat", "stats", "market"], "E3"], [["bank", "banks", "loan", "rate", "rates"], "F3"],
  [["blog", "post", "posts", "article", "articles"], "G6"], [["news"], "H6"], [["user", "users", "account", "accounts"], "I4"],
  [["enquiry", "enquiries", "inquiry", "inquiries"], "K4"], [["appointment", "appointments", "viewing", "viewings"], "L4"], [["lead", "leads"], "M3"],
  [["notification", "notifications"], "N3"], [["alert", "alerts", "saved"], "Z4"], [["source", "sources"], "S3"], [["media", "file", "files", "image", "images", "upload"], "T3"],
  [["log", "logs"], "U3"], [["key", "keys", "apikey"], "V5"],
];
const DESTRUCTIVE_WORDS = ["delete", "remove", "purge", "wipe", "reset", "restore", "drop", "destroy", "erase", "clear", "deploy", "build", "matrix", "permission", "permissions"];

/** The human-only action an unknown tool name most likely asked for ("property_delete" → A5), if any. */
export function guessHumanOnlyAction(requested: string): CatalogItem | undefined {
  const words = requested.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  if (!words.some((w) => DESTRUCTIVE_WORDS.includes(w))) return undefined;
  const hit = HUMAN_ONLY_WORDS.find(([keys]) => keys.some((k) => words.includes(k)));
  return hit ? catalogItem(hit[1]) : undefined;
}
