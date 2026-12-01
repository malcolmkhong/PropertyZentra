/**
 * Tool catalog — what the AI assistant can call, keyed to permission catalog
 * IDs. `roles` limits reachability (Q1); the matrix decides HOW an invocation
 * is handled (ALLOWED / APPROVAL / FORBIDDEN) — see gate.ts.
 */
import type { CatalogRole } from "@/lib/ai/permission-catalog";

export type ToolDef = {
  name: string; // executor key
  title: string; // human label
  catalogId: string; // permission catalog ID
  roles: CatalogRole[]; // who can invoke
  description: string; // LLM-facing: what it does, when to use it
  argsHint: string; // LLM-facing: arg names + types
};

export const TOOLS: ToolDef[] = [
  { name: "property_search", title: "Search listings", catalogId: "A1", roles: ["ADMIN", "AGENT", "USER"], description: "Search active property listings by keyword, city, price range, bedrooms, SALE/RENT.", argsHint: "{query?, city?, minPrice?, maxPrice?, bedrooms?, listingType?, limit?}" },
  { name: "property_get", title: "Listing details", catalogId: "A1", roles: ["ADMIN", "AGENT", "USER"], description: "Fetch one listing's details by id or slug.", argsHint: "{id? , slug?}" },
  { name: "transactions_summary", title: "Transaction summary", catalogId: "D1", roles: ["ADMIN", "AGENT", "USER"], description: "Aggregate subsale transaction records: count, average price, PSF, by property type.", argsHint: "{year?, propertyType?}" },
  { name: "market_stats_get", title: "Market statistics", catalogId: "E1", roles: ["ADMIN", "AGENT", "USER"], description: "Read recorded market statistics per area/year.", argsHint: "{year?}" },
  { name: "bank_rates_get", title: "Bank loan rates", catalogId: "F1", roles: ["ADMIN", "AGENT", "USER"], description: "List current home-loan products and indicative rates.", argsHint: "{}" },
  { name: "areas_list", title: "List areas", catalogId: "C1", roles: ["ADMIN", "AGENT", "USER"], description: "List coverage areas with active listing counts.", argsHint: "{}" },
  { name: "project_search", title: "Search projects", catalogId: "B1", roles: ["ADMIN", "AGENT", "USER"], description: "Search new-development projects by name or developer.", argsHint: "{query?, limit?}" },
  { name: "saved_properties_list", title: "My saved listings", catalogId: "A1", roles: ["ADMIN", "AGENT", "USER"], description: "List the signed-in user's saved properties.", argsHint: "{}" },
  { name: "enquiries_list", title: "List enquiries", catalogId: "K1", roles: ["ADMIN", "AGENT", "USER"], description: "Recent enquiries (admin: all; agent: directed to them; user: their own).", argsHint: "{}" },
  { name: "appointments_list", title: "List viewings", catalogId: "L1", roles: ["ADMIN", "AGENT", "USER"], description: "Viewing requests (admin: all; agent: their listings; user: their own).", argsHint: "{}" },
  { name: "leads_list", title: "List leads", catalogId: "M1", roles: ["ADMIN", "AGENT"], description: "Agent's own leads pipeline.", argsHint: "{}" },
  { name: "blog_list", title: "List blog posts", catalogId: "G1", roles: ["ADMIN"], description: "Recent blog articles with status.", argsHint: "{}" },
  { name: "news_list", title: "List news", catalogId: "H1", roles: ["ADMIN"], description: "Recent news entries with status.", argsHint: "{}" },
  { name: "users_list", title: "User summary", catalogId: "I1", roles: ["ADMIN"], description: "Platform user counts by role and the newest accounts.", argsHint: "{}" },
  { name: "ai_config_read", title: "AI config & usage", catalogId: "P1", roles: ["ADMIN"], description: "Provider, model, usage ledger totals and copilot fleet status.", argsHint: "{}" },
  { name: "approvals_list", title: "Pending approvals", catalogId: "R1", roles: ["ADMIN"], description: "The pending approval queue.", argsHint: "{}" },
  { name: "sources_list", title: "List research sources", catalogId: "S1", roles: ["ADMIN"], description: "Registered research sources and their status.", argsHint: "{}" },
  { name: "logs_read", title: "Read system logs", catalogId: "U1", roles: ["ADMIN"], description: "Recent system log entries, optionally filtered by level (INFO/WARN/ERROR/AUDIT).", argsHint: "{level?, limit?}" },
  { name: "api_platform_read", title: "API platform stats", catalogId: "V1", roles: ["ADMIN"], description: "Active API keys, subscriptions and 24h request volume.", argsHint: "{}" },
  { name: "settings_read", title: "Read settings", catalogId: "O1", roles: ["ADMIN"], description: "Non-secret platform settings overview.", argsHint: "{}" },
  { name: "property_create_draft", title: "Create listing draft", catalogId: "A2", roles: ["ADMIN", "AGENT"], description: "Create a new listing draft (status PENDING). Title and price required.", argsHint: "{title, price, description?, propertyType?, area?, city?, state?, address?, bedrooms?, bathrooms?, carParks?, builtUp?, tenure?, listingType?}" },
  { name: "property_update", title: "Update listing", catalogId: "A3", roles: ["ADMIN", "AGENT"], description: "Update a listing's price/description (agents: own listings only).", argsHint: "{id|slug, price?, description?, status?}" },
  { name: "blog_create_draft", title: "Create blog draft", catalogId: "G2", roles: ["ADMIN"], description: "Create a blog draft (IN_REVIEW) queued in the Approval Center.", argsHint: "{title, content, excerpt?, tags?}" },
  { name: "news_create_draft", title: "Create news draft", catalogId: "H2", roles: ["ADMIN"], description: "Create a news draft (PENDING) queued in the Approval Center.", argsHint: "{title, summary, content?, publisher?, category?}" },
  { name: "enquiry_reply", title: "Reply to enquiry", catalogId: "K2", roles: ["ADMIN", "AGENT"], description: "Post a reply message on an enquiry thread.", argsHint: "{inquiryId, message}" },
  { name: "lead_write", title: "Create / update lead", catalogId: "M2", roles: ["ADMIN", "AGENT"], description: "Create a lead or update an existing one (agents: own leads).", argsHint: "{id?, name?, phone?, email?, status?, interest?, notes?, source?}" },
  { name: "appointment_create", title: "Create viewing request", catalogId: "L2", roles: ["ADMIN", "AGENT"], description: "Create a viewing request for a listing.", argsHint: "{propertyId|propertySlug, preferredAt (ISO), guestName?, guestEmail?, guestPhone?, note?}" },
  { name: "appointment_update", title: "Update viewing status", catalogId: "L3", roles: ["ADMIN", "AGENT"], description: "Update a viewing request status.", argsHint: "{id, status}" },
  { name: "notification_send", title: "Send notification", catalogId: "N2", roles: ["ADMIN"], description: "Send a system notification to all users of a role (or everyone).", argsHint: "{title, body?, role?}" },
  { name: "setting_update", title: "Update site setting", catalogId: "O2", roles: ["ADMIN"], description: "Update one editable site setting (siteName, tagline, contactEmail, contactPhone, officeAddress, footerNote, currency, dataDisclaimer).", argsHint: "{key, value}" },
  { name: "copilot_config_update", title: "Configure copilot", catalogId: "P3", roles: ["ADMIN"], description: "Update a COPILOT's (AI worker) instructions, model or cost limit. Not for workflows.", argsHint: "{key (copilot key or name), instructions?, model?, costLimitUsd?}" },
  { name: "workflow_config_update", title: "Configure workflow", catalogId: "P4", roles: ["ADMIN"], description: "Update a WORKFLOW (a scheduled pipeline of copilots) — its trigger, interval, status or approval flag. Not for copilots.", argsHint: "{id (workflow id or name), status?, trigger?, intervalMinutes?, requireApproval?}" },
  { name: "automation_toggle", title: "Pause / resume automation", catalogId: "Q4", roles: ["ADMIN"], description: "Pause or resume a COPILOT (an AI worker like GEO/AEO Agent; use type=\"copilot\" with its key or name) — NOT for workflows. To pause a workflow use type=\"workflow\" instead.", argsHint: "{type: \"copilot\"|\"workflow\", key|id, paused: true|false}" },
  { name: "agent_run", title: "Run copilot now", catalogId: "Q1", roles: ["ADMIN"], description: "Execute a copilot immediately (real research run).", argsHint: "{key}" },
  { name: "workflow_run", title: "Run workflow now", catalogId: "Q2", roles: ["ADMIN"], description: "Execute a workflow immediately.", argsHint: "{id}" },
  { name: "approval_decide", title: "Resolve approval", catalogId: "R2", roles: ["ADMIN"], description: "Approve or reject a pending approval with real side effects.", argsHint: "{approvalId, action: APPROVE|REJECT, notes?}" },
  { name: "source_write", title: "Create / update source", catalogId: "S2", roles: ["ADMIN"], description: "Create or update a research source registration.", argsHint: "{name, url (https), type?, method?, accessLevel?, notes?}" },
  { name: "source_check", title: "Check source", catalogId: "S4", roles: ["ADMIN"], description: "Run a connectivity check on a research source.", argsHint: "{name}" },
];

export function toolsForRole(role: CatalogRole): ToolDef[] {
  return TOOLS.filter((t) => t.roles.includes(role));
}

export function toolByName(name: string): ToolDef | undefined {
  return TOOLS.find((t) => t.name === name);
}
