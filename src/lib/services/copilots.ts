/**
 * Copilot configuration writes — the single place for the PATCH rules of AI copilots.
 * Used by /api/admin/copilots/[id] and the AI assistant's copilot_config_update /
 * automation_toggle tools.
 *
 *   instructions  free text ("" / null clears)
 *   model         "" = follow the platform model (Settings → AI provider), at most 200 characters
 *   costLimitUsd  ≥ 0, capped at 10000
 *   status        IDLE | PAUSED (RUNNING / ERROR are set by the engine, never by hand)
 *   params        per copilot (see PARAM_FIELDS): news_research {maxItems 1–4},
 *                 blog_writer {topics: string[]}, market_research {topic: napic_release | banking_rates | weekly_digest};
 *                 null clears (built-in defaults / rotation)
 */
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { MARKET_TOPICS, MAX_ITEMS_RANGE, PARAM_FIELDS } from "@/lib/automation/agent-params";
import { ServiceError, actorMeta, isBlank, parseChoice, type ServiceActor } from "./service-utils";

export const COPILOT_SETTABLE_STATUSES = ["IDLE", "PAUSED"] as const;
export const COPILOT_MODEL_MAX = 200;
export const COPILOT_COST_LIMIT_MAX = 10000;

const STATUS_SYNONYMS = { RESUME: "IDLE", RESUMED: "IDLE", UNPAUSE: "IDLE", UNPAUSED: "IDLE", ACTIVE: "IDLE", ENABLED: "IDLE", ON: "IDLE", PAUSE: "PAUSED", OFF: "PAUSED", DISABLED: "PAUSED" };

type Body = Record<string, unknown>;

/** Validate run params for one copilot; returns the JSON to store or null (= defaults). */
function parseParams(copilotKey: string, copilotName: string, raw: unknown): string | null {
  if (isBlank(raw)) return null;
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new ServiceError("params must be valid JSON");
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new ServiceError("params must be a JSON object");
  const paramFields = parsed as Record<string, unknown>;
  const kind = PARAM_FIELDS[copilotKey]?.kind;
  if (!kind) {
    if (Object.keys(paramFields).length === 0) return null;
    throw new ServiceError(`${copilotName} has no run parameters — only ${Object.keys(PARAM_FIELDS).join(", ")} take params`);
  }
  const unknown = Object.keys(paramFields).filter((k) => k !== kind);
  if (unknown.length > 0) throw new ServiceError(`Unknown run parameter(s) for ${copilotName}: ${unknown.join(", ")} — it accepts only ${kind}`);
  if (!(kind in paramFields)) return null;

  if (kind === "maxItems") {
    const maxItems = Number(paramFields.maxItems);
    if (!Number.isInteger(maxItems) || maxItems < MAX_ITEMS_RANGE.min || maxItems > MAX_ITEMS_RANGE.max) {
      throw new ServiceError(`maxItems must be an integer between ${MAX_ITEMS_RANGE.min} and ${MAX_ITEMS_RANGE.max}`);
    }
    return JSON.stringify({ maxItems: maxItems });
  }
  if (kind === "topics") {
    if (!Array.isArray(paramFields.topics) || paramFields.topics.some((t) => typeof t !== "string")) throw new ServiceError("topics must be a list of topic texts");
    const topics = [...new Set((paramFields.topics as string[]).map((t) => t.trim()).filter(Boolean))];
    if (topics.length === 0) throw new ServiceError("topics needs at least one topic — send params null to use the built-in rotation");
    return JSON.stringify({ topics });
  }
  const topic = String(paramFields.topic ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  const allowed = MARKET_TOPICS.map((t) => t.value);
  if (!allowed.includes(topic as (typeof allowed)[number])) {
    throw new ServiceError(`Invalid topic "${String(paramFields.topic ?? "")}" — use one of: ${allowed.join(", ")} (or params null to rotate daily).`);
  }
  return JSON.stringify({ topic });
}

/** PATCH /api/admin/copilots/[key] rules — only the fields present in body change. */
export async function updateCopilot(key: string, body: Body, actor: ServiceActor) {
  const agent = await db.aiAgent.findUnique({ where: { key } });
  if (!agent) throw new ServiceError("Copilot not found", 404);
  const data: { instructions?: string | null; model?: string; costLimitUsd?: number; params?: string | null; status?: string } = {};

  if ("instructions" in body) data.instructions = isBlank(body.instructions) ? null : String(body.instructions);
  if ("model" in body) {
    const model = String(body.model ?? "").trim(); // empty = follow the platform model
    if (model.length > COPILOT_MODEL_MAX) throw new ServiceError(`Model id must be at most ${COPILOT_MODEL_MAX} characters`);
    data.model = model;
  }
  if ("costLimitUsd" in body) {
    const cost = isBlank(body.costLimitUsd) ? NaN : Number(body.costLimitUsd);
    if (!Number.isFinite(cost) || cost < 0) throw new ServiceError("costLimitUsd must be a non-negative number");
    data.costLimitUsd = Math.min(COPILOT_COST_LIMIT_MAX, cost);
  }
  if ("params" in body) data.params = parseParams(agent.key, agent.name, body.params);
  const nextStatus = "status" in body ? parseChoice(body.status, COPILOT_SETTABLE_STATUSES, "copilot status", STATUS_SYNONYMS) : null;
  if (nextStatus) data.status = nextStatus;

  if (Object.keys(data).length === 0) throw new ServiceError("No supported fields to update");

  const updated = await db.aiAgent.update({ where: { key }, data });

  if (nextStatus && nextStatus !== agent.status) {
    await db.systemLog.create({
      data: {
        level: "AUDIT", source: `agent:${key}`, action: "status",
        message: `${agent.name} status changed: ${agent.status} -> ${nextStatus}`,
        meta: JSON.stringify(actorMeta(actor, { key })),
      },
    });
  }
  const fields = [
    "instructions" in data ? "instructions" : null,
    "model" in data ? "model" : null,
    "costLimitUsd" in data ? "cost limit" : null,
    "params" in data ? "run params" : null,
  ].filter((f): f is string => f !== null);
  if (fields.length > 0) {
    await auditLog({ source: "admin", action: "agent_config", message: `${agent.name} configuration updated (${fields.join(", ")})`, meta: actorMeta(actor, { key, fields }) });
  }
  return { item: updated, fields, previousStatus: agent.status };
}
