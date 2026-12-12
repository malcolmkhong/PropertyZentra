/**
 * Workflow writes — the single place for the create / update rules of automation workflows.
 * Used by /api/admin/workflows (POST), /api/admin/workflows/[id] (PATCH) and the AI assistant's
 * workflow_config_update / automation_toggle tools, so a workflow is validated the same way
 * whoever edits it.
 *
 *   trigger         MANUAL | SCHEDULE
 *   intervalMinutes 1–10080, SCHEDULE workflows only (default 60); nextRunAt follows it
 *   status          ACTIVE | PAUSED
 *   timeoutMinutes  1–240 · maxRetries 0–10
 *   steps           ≥ 1 of {agentKey (an existing copilot key), params (object)}
 *   sourceNames     registered research source names
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import {
  ServiceError, actorMeta, isBlank, parseChoice, parseFlag, parseIntInRange, parseNameList, type ServiceActor,
} from "./service-utils";
import { textOrNull } from "@/lib/property/server/listing-fields";

export const WORKFLOW_TRIGGERS = ["MANUAL", "SCHEDULE"] as const;
export const WORKFLOW_STATUSES = ["ACTIVE", "PAUSED"] as const;
export const WORKFLOW_LIMITS = {
  interval: { min: 1, max: 10080, fallback: 60 },
  timeout: { min: 1, max: 240, fallback: 10 },
  retries: { min: 0, max: 10, fallback: 1 },
} as const;

/** Shape the admin screen reads back: the workflow with its latest 5 runs and total run count. */
export const WORKFLOW_INCLUDE = {
  runs: { orderBy: { startedAt: "desc" }, take: 5 },
  _count: { select: { runs: true } },
} satisfies Prisma.WorkflowInclude;

export type WorkflowStep = { agentKey: string; params: Record<string, unknown> };

type Body = Record<string, unknown>;

const TRIGGER_SYNONYMS = { SCHEDULED: "SCHEDULE", CRON: "SCHEDULE", TIMER: "SCHEDULE", MANUALLY: "MANUAL", ON_DEMAND: "MANUAL" };
const STATUS_SYNONYMS = { ACTIVATE: "ACTIVE", ACTIVATED: "ACTIVE", ON: "ACTIVE", RESUME: "ACTIVE", RESUMED: "ACTIVE", ENABLED: "ACTIVE", PAUSE: "PAUSED", OFF: "PAUSED", DISABLED: "PAUSED" };

const trigger = (raw: unknown) => parseChoice(raw, WORKFLOW_TRIGGERS, "trigger", TRIGGER_SYNONYMS);
const status = (raw: unknown) => parseChoice(raw, WORKFLOW_STATUSES, "workflow status", STATUS_SYNONYMS);
const interval = (raw: unknown) => parseIntInRange(raw, WORKFLOW_LIMITS.interval.min, WORKFLOW_LIMITS.interval.max, "intervalMinutes");
const timeout = (raw: unknown) => parseIntInRange(raw, WORKFLOW_LIMITS.timeout.min, WORKFLOW_LIMITS.timeout.max, "timeoutMinutes");
const retries = (raw: unknown) => parseIntInRange(raw, WORKFLOW_LIMITS.retries.min, WORKFLOW_LIMITS.retries.max, "maxRetries");

/** Steps in run order; every agentKey must be an existing copilot. */
async function parseSteps(raw: unknown): Promise<WorkflowStep[]> {
  if (!Array.isArray(raw) || raw.length === 0) throw new ServiceError("At least one agent step is required");
  const steps = raw.map((s, i): WorkflowStep => {
    if (!s || typeof s !== "object" || Array.isArray(s)) throw new ServiceError(`Step ${i + 1} must be {agentKey, params}`);
    const item = s as { agentKey?: unknown; params?: unknown };
    const agentKey = String(item.agentKey ?? "").trim();
    if (!agentKey) throw new ServiceError(`Step ${i + 1} needs an agentKey (copilot key)`);
    if (!isBlank(item.params) && (typeof item.params !== "object" || Array.isArray(item.params))) {
      throw new ServiceError(`Step ${i + 1} params must be an object`);
    }
    return { agentKey, params: (isBlank(item.params) ? {} : item.params) as Record<string, unknown> };
  });
  const copilots = await db.aiAgent.findMany({ select: { key: true }, orderBy: { key: "asc" } });
  const known = new Set(copilots.map((c) => c.key));
  const unknown = [...new Set(steps.map((s) => s.agentKey).filter((k) => !known.has(k)))];
  if (unknown.length > 0) throw new ServiceError(`Unknown copilot key(s): ${unknown.join(", ")} — use one of: ${[...known].join(", ")}.`);
  return steps;
}

/** Research sources the workflow's copilots read; every name must be registered. */
async function parseSourceNames(raw: unknown): Promise<string[]> {
  const names = parseNameList(raw, "sourceNames");
  if (names.length === 0) return names;
  const found = await db.researchSource.findMany({ where: { name: { in: names } }, select: { name: true } });
  const missing = names.filter((n) => !found.some((f) => f.name === n));
  if (missing.length > 0) {
    const all = await db.researchSource.findMany({ select: { name: true }, orderBy: { name: "asc" } });
    throw new ServiceError(`Unknown research source(s): ${missing.join(", ")} — registered sources: ${all.map((s) => s.name).join(", ") || "none"}.`);
  }
  return names;
}

const nextRunFrom = (minutes: number) => new Date(Date.now() + minutes * 60000);

/** POST /api/admin/workflows rules. Returns the created workflow (with its runs summary). */
export async function createWorkflow(body: Body, actor: ServiceActor) {
  const name = textOrNull(body.name);
  if (!name) throw new ServiceError("Name is required");
  const requestedTrigger = trigger(body.trigger) ?? "MANUAL";
  const givenInterval = interval(body.intervalMinutes);
  if (requestedTrigger !== "SCHEDULE" && givenInterval !== null) throw new ServiceError("intervalMinutes only applies to SCHEDULE workflows — set trigger SCHEDULE as well");
  const intervalMinutes = requestedTrigger === "SCHEDULE" ? givenInterval ?? WORKFLOW_LIMITS.interval.fallback : null;
  const steps = await parseSteps(body.steps);
  const sourceNames = await parseSourceNames(body.sourceNames);

  const workflow = await db.workflow.create({
    data: {
      name,
      description: textOrNull(body.description),
      trigger: requestedTrigger,
      intervalMinutes,
      status: status(body.status) ?? "ACTIVE",
      requireApproval: parseFlag(body.requireApproval, "requireApproval") ?? true,
      timeoutMinutes: timeout(body.timeoutMinutes) ?? WORKFLOW_LIMITS.timeout.fallback,
      maxRetries: retries(body.maxRetries) ?? WORKFLOW_LIMITS.retries.fallback,
      steps: JSON.stringify(steps),
      sourceNames: JSON.stringify(sourceNames),
      nextRunAt: intervalMinutes ? nextRunFrom(intervalMinutes) : null,
    },
    include: WORKFLOW_INCLUDE,
  });

  await auditLog({
    source: "admin",
    action: "workflow_create",
    message: `Workflow created: ${workflow.name} (${workflow.trigger}${intervalMinutes ? `, every ${intervalMinutes} min` : ""}, ${steps.length} steps)`,
    meta: actorMeta(actor, { id: workflow.id }),
  });
  return workflow;
}

/**
 * PATCH /api/admin/workflows/[id] rules — only the fields present in body change.
 * Returns the updated workflow plus the stored fields that were written.
 */
export async function updateWorkflow(id: string, body: Body, actor: ServiceActor) {
  const existing = await db.workflow.findUnique({ where: { id } });
  if (!existing) throw new ServiceError("Workflow not found", 404);
  const data: Prisma.WorkflowUpdateInput = {};

  if ("name" in body) {
    const name = textOrNull(body.name);
    if (!name) throw new ServiceError("Name cannot be empty");
    data.name = name;
  }
  if ("description" in body) data.description = textOrNull(body.description);

  const requestedTrigger = "trigger" in body ? trigger(body.trigger) : null;
  const triggerChanged = requestedTrigger !== null && requestedTrigger !== existing.trigger;
  if (triggerChanged) data.trigger = requestedTrigger;
  const effectiveTrigger = requestedTrigger ?? existing.trigger;

  let effectiveInterval = existing.intervalMinutes;
  if ("intervalMinutes" in body) {
    const value = interval(body.intervalMinutes);
    if (value !== null && effectiveTrigger !== "SCHEDULE") throw new ServiceError("intervalMinutes only applies to SCHEDULE workflows — set trigger SCHEDULE as well");
    if (value === null && effectiveTrigger === "SCHEDULE") throw new ServiceError(`Scheduled workflows need intervalMinutes (${WORKFLOW_LIMITS.interval.min}–${WORKFLOW_LIMITS.interval.max})`);
    effectiveInterval = value;
    data.intervalMinutes = value;
  } else if (effectiveTrigger === "SCHEDULE" && existing.intervalMinutes === null) {
    effectiveInterval = WORKFLOW_LIMITS.interval.fallback; // switched to SCHEDULE without an interval
    data.intervalMinutes = effectiveInterval;
  }
  const intervalChanged = effectiveInterval !== existing.intervalMinutes;

  const newStatus = "status" in body ? status(body.status) : null;
  if (newStatus) data.status = newStatus;
  if ("requireApproval" in body) {
    const flag = parseFlag(body.requireApproval, "requireApproval");
    if (flag !== null) data.requireApproval = flag;
  }
  if ("timeoutMinutes" in body) {
    const timeoutMinutes = timeout(body.timeoutMinutes);
    if (timeoutMinutes === null) throw new ServiceError(`timeoutMinutes must be a whole number between ${WORKFLOW_LIMITS.timeout.min} and ${WORKFLOW_LIMITS.timeout.max}`);
    data.timeoutMinutes = timeoutMinutes;
  }
  if ("maxRetries" in body) {
    const maxRetries = retries(body.maxRetries);
    if (maxRetries === null) throw new ServiceError(`maxRetries must be a whole number between ${WORKFLOW_LIMITS.retries.min} and ${WORKFLOW_LIMITS.retries.max}`);
    data.maxRetries = maxRetries;
  }
  if ("steps" in body) data.steps = JSON.stringify(await parseSteps(body.steps));
  if ("sourceNames" in body) data.sourceNames = JSON.stringify(await parseSourceNames(body.sourceNames));

  if (Object.keys(data).length === 0) throw new ServiceError("No supported fields to update");

  // nextRunAt maintenance: SCHEDULE workflows always need a due time; MANUAL clears it
  if (effectiveTrigger === "SCHEDULE") {
    if (existing.nextRunAt === null || intervalChanged || triggerChanged) {
      data.nextRunAt = nextRunFrom(effectiveInterval ?? WORKFLOW_LIMITS.interval.fallback);
    }
  } else {
    data.nextRunAt = null;
  }

  const updated = await db.workflow.update({ where: { id }, data, include: WORKFLOW_INCLUDE });

  if (newStatus && newStatus !== existing.status) {
    await auditLog({
      source: "admin",
      action: "workflow_status",
      message: `Workflow "${updated.name}" status: ${existing.status} -> ${newStatus}`,
      meta: actorMeta(actor, { id }),
    });
  }
  if (data.nextRunAt) {
    await auditLog({
      level: "INFO",
      source: "scheduler",
      action: "schedule",
      message: `Workflow "${updated.name}" next run scheduled for ${(updated.nextRunAt ?? new Date()).toISOString()}`,
      meta: { id, trigger: effectiveTrigger },
    });
  }
  const fields = Object.keys(data);
  await auditLog({ source: "admin", action: "workflow_edit", message: `Workflow "${updated.name}" updated`, meta: actorMeta(actor, { id, fields }) });
  return { item: updated, fields, previousStatus: existing.status };
}
