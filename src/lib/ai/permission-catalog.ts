/**
 * AI permission catalog + three-tier decision matrix — pure data module
 * (safe to import from client components; no DB access here).
 *
 * Decisions: ALLOWED (execute immediately) / APPROVAL (queue in the Approval
 * Center and execute only after a human approves) / FORBIDDEN (refuse).
 *
 * The matrix is stored in Setting `aiPermissionMatrix` as JSON keyed by the
 * catalog IDs below, editable in Admin → Settings → AI permissions. Role
 * reachability is fixed by the product spec (Q1) and shown in the UI.
 */

export type MatrixDecision = "ALLOWED" | "APPROVAL" | "FORBIDDEN";
export type CatalogRole = "ADMIN" | "AGENT" | "USER";

export type CatalogItem = {
  id: string; // matrix key, e.g. "A1"
  domain: string; // display grouping
  label: string; // operation description
  roles: CatalogRole[]; // who can even invoke it (Q1 boundaries)
  executor: string | null; // tool key that implements it (null = human-only action)
};

export const CATALOG: CatalogItem[] = [
  // Properties
  { id: "A1", domain: "Properties", label: "Read / search listings and market prices", roles: ["ADMIN", "AGENT", "USER"], executor: "property_search" },
  { id: "A2", domain: "Properties", label: "Create listing draft", roles: ["ADMIN", "AGENT"], executor: "property_create_draft" },
  { id: "A3", domain: "Properties", label: "Update listing fields (own listings for agents)", roles: ["ADMIN", "AGENT"], executor: "property_update" },
  { id: "A4", domain: "Properties", label: "Publish / unpublish / verify listing", roles: ["ADMIN"], executor: null },
  { id: "A5", domain: "Properties", label: "Delete listing", roles: ["ADMIN"], executor: null },
  { id: "A6", domain: "Properties", label: "Bulk import / overwrite listing data", roles: ["ADMIN"], executor: null },
  // Projects
  { id: "B1", domain: "Projects", label: "Read projects", roles: ["ADMIN", "AGENT", "USER"], executor: "project_search" },
  { id: "B2", domain: "Projects", label: "Create project", roles: ["ADMIN"], executor: null },
  { id: "B3", domain: "Projects", label: "Update project", roles: ["ADMIN"], executor: null },
  { id: "B4", domain: "Projects", label: "Publish / verify project", roles: ["ADMIN"], executor: null },
  { id: "B5", domain: "Projects", label: "Delete project", roles: ["ADMIN"], executor: null },
  // Areas
  { id: "C1", domain: "Areas", label: "Read areas", roles: ["ADMIN", "AGENT", "USER"], executor: "areas_list" },
  { id: "C2", domain: "Areas", label: "Create area", roles: ["ADMIN"], executor: null },
  { id: "C3", domain: "Areas", label: "Update area", roles: ["ADMIN"], executor: null },
  { id: "C4", domain: "Areas", label: "Delete area", roles: ["ADMIN"], executor: null },
  // Transactions
  { id: "D1", domain: "Transactions", label: "Read transaction records / summaries", roles: ["ADMIN", "AGENT", "USER"], executor: "transactions_summary" },
  { id: "D2", domain: "Transactions", label: "Create / update transaction records", roles: ["ADMIN"], executor: null },
  { id: "D3", domain: "Transactions", label: "Delete transaction records", roles: ["ADMIN"], executor: null },
  { id: "D4", domain: "Transactions", label: "Bulk import transactions", roles: ["ADMIN"], executor: null },
  // Market statistics
  { id: "E1", domain: "Market statistics", label: "Read market statistics", roles: ["ADMIN", "AGENT", "USER"], executor: "market_stats_get" },
  { id: "E2", domain: "Market statistics", label: "Create / update statistics", roles: ["ADMIN"], executor: null },
  { id: "E3", domain: "Market statistics", label: "Delete statistics", roles: ["ADMIN"], executor: null },
  // Banking
  { id: "F1", domain: "Banking", label: "Read banks / loan products / rates", roles: ["ADMIN", "AGENT", "USER"], executor: "bank_rates_get" },
  { id: "F2", domain: "Banking", label: "Create / update banking data", roles: ["ADMIN"], executor: null },
  { id: "F3", domain: "Banking", label: "Delete banking data", roles: ["ADMIN"], executor: null },
  // Blog
  { id: "G1", domain: "Blog", label: "Read blog articles", roles: ["ADMIN"], executor: "blog_list" },
  { id: "G2", domain: "Blog", label: "Create blog draft", roles: ["ADMIN"], executor: "blog_create_draft" },
  { id: "G3", domain: "Blog", label: "Update blog draft", roles: ["ADMIN"], executor: null },
  { id: "G4", domain: "Blog", label: "Publish blog article", roles: ["ADMIN"], executor: null },
  { id: "G5", domain: "Blog", label: "Archive / delete blog article", roles: ["ADMIN"], executor: null },
  // News
  { id: "H1", domain: "News", label: "Read news articles", roles: ["ADMIN"], executor: "news_list" },
  { id: "H2", domain: "News", label: "Create news draft", roles: ["ADMIN"], executor: "news_create_draft" },
  { id: "H3", domain: "News", label: "Update news draft", roles: ["ADMIN"], executor: null },
  { id: "H4", domain: "News", label: "Publish news article", roles: ["ADMIN"], executor: null },
  { id: "H5", domain: "News", label: "Archive / delete news article", roles: ["ADMIN"], executor: null },
  // Users
  { id: "I1", domain: "Users", label: "Read user directory / profiles", roles: ["ADMIN"], executor: "users_list" },
  { id: "I2", domain: "Users", label: "Create user account", roles: ["ADMIN"], executor: null },
  { id: "I3", domain: "Users", label: "Change role / suspend / ban user", roles: ["ADMIN"], executor: null },
  { id: "I4", domain: "Users", label: "Delete user", roles: ["ADMIN"], executor: null },
  // Agent applications
  { id: "J1", domain: "Agent applications", label: "Read agent applications", roles: ["ADMIN"], executor: null },
  { id: "J2", domain: "Agent applications", label: "Approve / reject application", roles: ["ADMIN"], executor: null },
  { id: "J3", domain: "Agent applications", label: "Suspend agent", roles: ["ADMIN"], executor: null },
  // Enquiries
  { id: "K1", domain: "Enquiries", label: "Read enquiries (own scope for agent / user)", roles: ["ADMIN", "AGENT", "USER"], executor: "enquiries_list" },
  { id: "K2", domain: "Enquiries", label: "Reply to enquiry", roles: ["ADMIN", "AGENT"], executor: "enquiry_reply" },
  { id: "K3", domain: "Enquiries", label: "Update enquiry status / assignment", roles: ["ADMIN", "AGENT"], executor: null },
  { id: "K4", domain: "Enquiries", label: "Delete enquiry", roles: ["ADMIN"], executor: null },
  // Appointments
  { id: "L1", domain: "Appointments", label: "Read viewing appointments (own scope)", roles: ["ADMIN", "AGENT", "USER"], executor: "appointments_list" },
  { id: "L2", domain: "Appointments", label: "Create appointment", roles: ["ADMIN", "AGENT"], executor: "appointment_create" },
  { id: "L3", domain: "Appointments", label: "Update appointment status", roles: ["ADMIN", "AGENT"], executor: "appointment_update" },
  { id: "L4", domain: "Appointments", label: "Delete appointment", roles: ["ADMIN"], executor: null },
  // Leads
  { id: "M1", domain: "Leads", label: "Read own leads", roles: ["ADMIN", "AGENT"], executor: "leads_list" },
  { id: "M2", domain: "Leads", label: "Create / update own leads", roles: ["ADMIN", "AGENT"], executor: "lead_write" },
  { id: "M3", domain: "Leads", label: "Delete leads", roles: ["ADMIN"], executor: null },
  // Notifications
  { id: "N1", domain: "Notifications", label: "Read own notifications", roles: ["ADMIN", "AGENT", "USER"], executor: null },
  { id: "N2", domain: "Notifications", label: "Send system notification to users", roles: ["ADMIN"], executor: "notification_send" },
  { id: "N3", domain: "Notifications", label: "Delete notifications", roles: ["ADMIN"], executor: null },
  // Platform settings
  { id: "O1", domain: "Platform settings", label: "Read platform settings", roles: ["ADMIN"], executor: "settings_read" },
  { id: "O2", domain: "Platform settings", label: "Update site configuration (contact, tagline...)", roles: ["ADMIN"], executor: "setting_update" },
  { id: "O3", domain: "Platform settings", label: "Change feature flags / aiAutoPublish", roles: ["ADMIN"], executor: null },
  // AI configuration
  { id: "P1", domain: "AI configuration", label: "Read AI config, copilots, usage ledger", roles: ["ADMIN"], executor: "ai_config_read" },
  { id: "P2", domain: "AI configuration", label: "Change AI provider / API key / model", roles: ["ADMIN"], executor: null },
  { id: "P3", domain: "AI configuration", label: "Create / update copilot configuration", roles: ["ADMIN"], executor: "copilot_config_update" },
  { id: "P4", domain: "AI configuration", label: "Create / update workflow configuration", roles: ["ADMIN"], executor: "workflow_config_update" },
  { id: "P5", domain: "AI configuration", label: "Modify the AI permission matrix itself", roles: ["ADMIN"], executor: null },
  // Automation execution
  { id: "Q1", domain: "Automation execution", label: "Run a copilot now", roles: ["ADMIN"], executor: "agent_run" },
  { id: "Q2", domain: "Automation execution", label: "Run a workflow now", roles: ["ADMIN"], executor: "workflow_run" },
  { id: "Q3", domain: "Automation execution", label: "Cancel a running execution", roles: ["ADMIN"], executor: null },
  { id: "Q4", domain: "Automation execution", label: "Pause / resume copilots or workflows", roles: ["ADMIN"], executor: "automation_toggle" },
  // Approvals
  { id: "R1", domain: "Approvals", label: "Read pending approval queue", roles: ["ADMIN"], executor: "approvals_list" },
  { id: "R2", domain: "Approvals", label: "Approve / reject (triggers real side effects)", roles: ["ADMIN"], executor: "approval_decide" },
  // Research sources
  { id: "S1", domain: "Research sources", label: "Read research sources", roles: ["ADMIN"], executor: "sources_list" },
  { id: "S2", domain: "Research sources", label: "Create / update research source", roles: ["ADMIN"], executor: "source_write" },
  { id: "S3", domain: "Research sources", label: "Delete research source", roles: ["ADMIN"], executor: null },
  { id: "S4", domain: "Research sources", label: "Run connectivity check / sync", roles: ["ADMIN"], executor: "source_check" },
  // Files
  { id: "T1", domain: "Files & uploads", label: "List / read uploaded media", roles: ["ADMIN"], executor: null },
  { id: "T2", domain: "Files & uploads", label: "Upload a file", roles: ["ADMIN"], executor: null },
  { id: "T3", domain: "Files & uploads", label: "Delete / replace media", roles: ["ADMIN"], executor: null },
  // Logs & usage
  { id: "U1", domain: "Logs & usage", label: "Read system logs / AI usage ledger", roles: ["ADMIN"], executor: "logs_read" },
  { id: "U2", domain: "Logs & usage", label: "Export logs", roles: ["ADMIN"], executor: null },
  { id: "U3", domain: "Logs & usage", label: "Purge / delete logs", roles: ["ADMIN"], executor: null },
  // API platform
  { id: "V1", domain: "API platform", label: "Read API keys / subscriptions / usage", roles: ["ADMIN"], executor: "api_platform_read" },
  { id: "V2", domain: "API platform", label: "Create API key", roles: ["ADMIN"], executor: null },
  { id: "V3", domain: "API platform", label: "Revoke API key", roles: ["ADMIN"], executor: null },
  { id: "V4", domain: "API platform", label: "Toggle v1 resource on/off", roles: ["ADMIN"], executor: null },
  { id: "V5", domain: "API platform", label: "Delete API key", roles: ["ADMIN"], executor: null },
  // Data management
  { id: "W1", domain: "Data management", label: "Export database backup", roles: ["ADMIN"], executor: null },
  { id: "W2", domain: "Data management", label: "Import / restore data", roles: ["ADMIN"], executor: null },
  { id: "W3", domain: "Data management", label: "Reset / wipe database", roles: ["ADMIN"], executor: null },
  // Code & deploy
  { id: "X1", domain: "Code & deploy", label: "Read source code / config files", roles: ["ADMIN"], executor: null },
  { id: "X2", domain: "Code & deploy", label: "Modify source code / config", roles: ["ADMIN"], executor: null },
  { id: "X3", domain: "Code & deploy", label: "Run build / deploy", roles: ["ADMIN"], executor: null },
];

export const CATALOG_DOMAINS = Array.from(new Set(CATALOG.map((c) => c.domain)));

const READ_IDS = ["A1", "B1", "C1", "D1", "E1", "F1", "G1", "H1", "I1", "J1", "K1", "L1", "M1", "N1", "O1", "P1", "R1", "S1", "T1", "U1", "V1"];
const APPROVAL_IDS = [
  "A2", "A3", "A4", "B2", "B3", "B4", "C2", "C3", "D2", "E2", "F2",
  "G2", "G3", "G4", "H2", "H3", "H4", "K2", "K3", "L2", "L3", "M2",
  "N2", "O2", "P3", "P4", "Q1", "Q2", "Q3", "Q4", "R2", "S2", "S4", "T2", "U2", "W1",
];
const FORBIDDEN_IDS = [
  "A5", "A6", "B5", "C4", "D3", "D4", "E3", "F3", "G5", "H5",
  "I2", "I3", "I4", "J2", "J3", "K4", "L4", "M3", "N3", "O3",
  "P2", "P5", "S3", "T3", "U3", "V2", "V3", "V4", "V5", "W2", "W3", "X1", "X2", "X3",
];

export const DEFAULT_MATRIX: Record<string, MatrixDecision> = Object.fromEntries([
  ...READ_IDS.map((id) => [id, "ALLOWED"] as const),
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
