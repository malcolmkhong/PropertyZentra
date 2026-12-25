/**
 * [INPUT]: depends on every tool executor module and ToolAuthorization from the policy kernel
 * [OUTPUT]: exports executeAuthorizedTool(), previewTool(), PREFLIGHT_TOOLS, maskSecrets(), secretArgValues() and executor types
 * [POS]: sole executor dispatch layer; live execution requires a policy authorization and preflight is dry-run only
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * AI tool executors — the single read/write layer the chat assistant uses to
 * interact with the platform. Every tool declares its permission catalog ID
 * (enforced by policy/index.ts + gate.ts) and scopes data by the caller's role:
 *   ADMIN -> platform-wide; AGENT -> own business data; USER -> own + public.
 *
 * Live execution is only exported through `executeAuthorizedTool`, which takes a
 * policy authorization; `previewTool` is dry-run preflight only.
 *
 * Tool outputs are structured: `summary` goes back to the LLM, `data` (cards /
 * tables / images) is rendered by the chat UI, never shown as raw JSON by
 * default (raw payloads stay in ChatMessage.meta and SystemLog for audit).
 */
import type { ExecutorMap, ToolArgs, ToolContext, ToolResult } from "./types";
import type { ToolAuthorization } from "@/lib/ai/policy";
import { ServiceError, validateToolArgs } from "@/lib/core/validation";
import { propertyReadExecutors } from "./property-reads";
import { mapReadExecutors } from "./map-reads";
import { listingsExecutors } from "./listings";
import { listingPropertyExecutors } from "./listings-properties";
import { marketReadExecutors } from "./market-reads";
import { marketExecutors } from "./market";
import { contentExecutors } from "./content";
import { customerReadExecutors } from "./customer-reads";
import { customersExecutors } from "./customers";
import { peopleExecutors } from "./people";
import { automationReadExecutors } from "./automation-reads";
import { automationExecutors } from "./automation";
import { automationConfigExecutors } from "./automation-config";
import { systemExecutors } from "./system";
import { billingExecutors } from "./billing";
import { accountExecutors } from "./account";
import { calendarExecutors } from "./calendar";
import { knowledgeSearchExecutors } from "./knowledge";

export { maskSecrets, secretArgValues } from "./types";
export type { ActorRole, PreflightTarget, ToolArgs, ToolContext, ToolResult } from "./types";

const EXECUTORS: ExecutorMap = {
  ...propertyReadExecutors,
  ...mapReadExecutors,
  ...listingPropertyExecutors,
  ...listingsExecutors,
  ...marketReadExecutors,
  ...marketExecutors,
  ...contentExecutors,
  ...customerReadExecutors,
  ...customersExecutors,
  ...peopleExecutors,
  ...automationReadExecutors,
  ...automationExecutors,
  ...automationConfigExecutors,
  ...systemExecutors,
  ...billingExecutors,
  ...accountExecutors,
  // calendar last: its appointment_update extends the older viewing status tool with
  // PROPOSED / NO_SHOW transitions while keeping the existing moves intact.
  ...calendarExecutors,
  ...knowledgeSearchExecutors,
};

/**
 * Write tools whose executor honours ctx.dryRun: it runs every lookup, ownership and value
 * check and returns before its first write. Only these are preflighted before an approval is
 * queued — a tool missing here is queued unchecked (never half-executed by a preflight).
 */
export const PREFLIGHT_TOOLS = new Set([
  "property_create_draft", "property_update", "property_moderate",
  "project_create", "project_update", "project_publish", "area_create", "area_update",
  "transaction_write", "transactions_import", "market_stat_write", "banking_write",
  "blog_create_draft", "blog_update", "blog_publish", "blog_archive",
  "news_create_draft", "news_update", "news_publish", "news_archive",
  "enquiry_reply", "enquiry_update", "lead_write", "appointment_create", "appointment_update", "viewing_cancel", "viewing_request_create", "enquiry_create", "notification_send",
  "calendar_entry_write", "appointment_propose_time", "appointment_respond_proposal", "availability_write", "appointment_mark_no_show",
  "user_create", "user_update", "agent_application_decide", "agent_suspend",
  "agent_run", "workflow_run", "approval_decide", "source_check", "run_cancel",
  "workflow_config_update", "copilot_config_update", "automation_toggle", "source_write", "ai_models_fetch", "ai_provider_update",
  "setting_update", "settings_write", "media_upload", "logs_export", "api_key_create", "api_key_revoke", "api_resource_toggle", "db_backup",
  "credits_adjust", "daily_bonus_set", "api_subscription_write", "profile_update", "alert_write", "agent_apply",
]);

async function runExecutor(name: string, args: ToolArgs, ctx: ToolContext): Promise<ToolResult> {
  const fn = EXECUTORS[name];
  if (!fn) throw new Error("The assistant has no way to do this — it is done by a person in the admin screens");
  const validated = validateToolArgs(args);
  if (!validated.ok) throw new ServiceError(validated.message, validated.httpStatus, { stage: validated.stage, code: validated.code, stageStatus: validated.status, component: "ai:runtime" });
  return fn(validated.value as ToolArgs, ctx);
}

/**
 * Execute a tool only after the policy kernel authorized the same tool and actor.
 * `executeTool` is intentionally not exported: every live call enters through the gate or
 * the stored-action runner after `authorizeToolForPolicy` / `authorizeStoredTool`.
 */
export async function executeAuthorizedTool(
  authorization: Extract<ToolAuthorization, { ok: true }>,
  args: ToolArgs,
  ctx: ToolContext,
): Promise<ToolResult> {
  if (!authorization.ok) throw new Error("The tool call is not authorized");
  return runExecutor(authorization.tool.name, args, { ...ctx, role: authorization.policy.actorRole });
}

/** Preflight only: dry-run a write tool without touching data. Never a live execution path. */
export async function previewTool(name: string, args: ToolArgs, ctx: ToolContext): Promise<ToolResult> {
  if (!PREFLIGHT_TOOLS.has(name)) throw new Error("This action has no preflight check");
  return runExecutor(name, args, { ...ctx, dryRun: true });
}
