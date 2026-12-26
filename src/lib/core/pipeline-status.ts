/**
 * [INPUT]: depends on the central validation status store, scheduler gate, Prisma workflow/job/log/payment/agent rows, AI diagnostics, AI incident and existing payment/storage configuration readers
 * [OUTPUT]: exports collectSystemStatus(), getDependencyHealth() and the SystemStatusReport component view used by admin diagnostics, AI overview, health and nav badge
 * [POS]: single server-side status collector for the central validation system; derives live status from existing probes and persisted stage outcomes without a second readiness implementation
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import { shouldStartInProcessScheduler } from "@/lib/automation/scheduler-gate";
import {
  FAILURE_WINDOW_MS,
  type StageStatus,
  type StoredComponentStatus,
  type SystemComponent,
  type SystemStatusReport,
  readComponentStatuses,
} from "@/lib/core/validation";
import type { AiConfigurationDiagnostic } from "@/lib/ai/diagnostics";
import type { AiIncident } from "@/lib/ai/ai-incident";

const TICK_FRESH_MS = 5 * 60_000;
const IN_PROCESS_HEARTBEAT_FRESH_MS = 20 * 60_000;

type Row = Record<string, any>;

function result<T>(settled: PromiseSettledResult<T>, fallback: T): T {
  return settled.status === "fulfilled" ? settled.value : fallback;
}

function minuteLabel(iso: string | undefined): string {
  return iso ? `${Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000))} min ago` : "never";
}

function component(
  id: string,
  area: string,
  label: string,
  stage: SystemComponent["stage"],
  status: StageStatus,
  message: string,
  extra: Partial<StoredComponentStatus> & { link?: string; details?: Record<string, string | number | boolean | null> } = {},
): SystemComponent {
  const now = new Date().toISOString();
  return {
    id,
    area,
    label,
    stage,
    status,
    message,
    updatedAt: extra.updatedAt ?? now,
    ...extra,
  };
}

/** Used when a domain has no stored failure/success; stale failures older than 24h stop showing red. */
function storedDomain(stored: Record<string, { area: string; label: string } & StoredComponentStatus>, id: string): StoredComponentStatus | null {
  const row = stored[id];
  if (!row) return null;
  if (row.status === "failing" && row.lastFailureAt && Date.now() - Date.parse(row.lastFailureAt) > FAILURE_WINDOW_MS) return null;
  return row;
}

export async function collectSystemStatus(): Promise<SystemStatusReport> {
  let dbOk = true;
  try {
    await db.$queryRaw`SELECT 1`;
  } catch {
    dbOk = false;
  }

  const [stored, aiDiagnostic, incident, r2Configured, payments] = await Promise.all([
    readComponentStatuses(),
    import("@/lib/ai/diagnostics").then((m) => m.getAiConfigurationDiagnostic()).catch(() => null),
    import("@/lib/ai/ai-incident").then((m) => m.currentAiIncident()).catch(() => null),
    import("@/lib/storage/r2").then((m) => m.r2Configured()).catch(() => false),
    import("@/lib/payments/payments").then((m) => Promise.all([m.readStripeConfig(), m.readIpay88Config()])).catch(() => null),
  ]);

  const workflowQueries = dbOk
    ? await Promise.allSettled([
        db.workflow.groupBy({ by: ["status"], _count: { _all: true } }),
        db.workflowRun.count({ where: { status: { in: ["FAILED", "PARTIAL"] }, startedAt: { gte: new Date(Date.now() - 24 * 3600_000) } } }),
        db.workflowRun.findFirst({ where: { status: { in: ["FAILED", "PARTIAL"] } }, orderBy: { startedAt: "desc" }, select: { status: true, error: true, startedAt: true, workflow: { select: { name: true } } } }),
        db.workflow.findFirst({ where: { status: "ACTIVE", trigger: "SCHEDULE", nextRunAt: { not: null } }, orderBy: { nextRunAt: "asc" }, select: { name: true, nextRunAt: true } }),
        db.systemLog.findFirst({ where: { source: "scheduler", action: "tick" }, orderBy: { createdAt: "desc" }, select: { createdAt: true, message: true } }),
        db.workflow.count({ where: { status: "ACTIVE", trigger: "SCHEDULE" } }),
      ])
    : [];
  const wfGroups = result(workflowQueries[0] ?? ({ status: "rejected", reason: "db unavailable" } as PromiseRejectedResult), [] as Row[]);
  const failedRuns24h = result(workflowQueries[1] ?? ({ status: "rejected", reason: "db unavailable" } as PromiseRejectedResult), 0 as number);
  const latestFailedRun = result(workflowQueries[2] ?? ({ status: "rejected", reason: "db unavailable" } as PromiseRejectedResult), null as Row | null);
  const nextWorkflow = result(workflowQueries[3] ?? ({ status: "rejected", reason: "db unavailable" } as PromiseRejectedResult), null as Row | null);
  const latestTick = result(workflowQueries[4] ?? ({ status: "rejected", reason: "db unavailable" } as PromiseRejectedResult), null as Row | null);
  const scheduledActive = result(workflowQueries[5] ?? ({ status: "rejected", reason: "db unavailable" } as PromiseRejectedResult), 0 as number);

  const jobQueries = dbOk
    ? await Promise.allSettled([
        db.aiJobLedger.groupBy({ by: ["status"], _count: { _all: true } }),
        db.aiJobLedger.findFirst({ where: { status: "DEAD_LETTER" }, orderBy: { updatedAt: "desc" }, select: { jobKey: true, error: true, updatedAt: true } }),
        db.paymentOrder.count({ where: { status: "PENDING" } }),
      ])
    : [];
  const jobGroups = result(jobQueries[0] ?? ({ status: "rejected", reason: "db unavailable" } as PromiseRejectedResult), [] as Row[]);
  const latestDeadJob = result(jobQueries[1] ?? ({ status: "rejected", reason: "db unavailable" } as PromiseRejectedResult), null as Row | null);
  const pendingOrders = result(jobQueries[2] ?? ({ status: "rejected", reason: "db unavailable" } as PromiseRejectedResult), 0 as number);

  const agentGroups = dbOk
    ? await db.aiAgent.groupBy({ by: ["status"], _count: { _all: true } }).catch(() => [] as Row[])
    : [];
  const contentCounts = dbOk
    ? await Promise.all([
        db.blogPost.count({ where: { status: "PUBLISHED" } }).catch(() => 0),
        db.newsArticle.count({ where: { status: "PUBLISHED" } }).catch(() => 0),
        db.researchSource.count({ where: { status: "ACTIVE" } }).catch(() => 0),
      ])
    : [0, 0, 0];

  const byStatus = (groups: Row[]): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const group of groups) out[String(group.status)] = Number(group._count?._all ?? 0);
    return out;
  };
  const wfCounts = byStatus(wfGroups);
  const jobCounts = byStatus(jobGroups);
  const agentCounts = byStatus(agentGroups);
  const activeScheduled = Number(scheduledActive ?? 0);
  const workflowTotal = Object.values(wfCounts).reduce((sum, n) => sum + n, 0);
  const agentTotal = Object.values(agentCounts).reduce((sum, n) => sum + n, 0);

  const components: SystemComponent[] = [];
  components.push(component("platform:database", "Platform", "Database", "execution", dbOk ? "ok" : "failing",
    dbOk ? "Database responds." : "Database check failed — every data-backed area is blocked.", { link: "/api/health" }));

  // AI configuration and live runtime
  const aiIssues = aiDiagnostic?.issues ?? [];
  components.push(component(
    "ai:provider", "AI", "AI provider configuration", "config",
    !aiDiagnostic ? "failing" : aiDiagnostic.ok ? "ok" : "misconfigured",
    !aiDiagnostic ? "AI diagnostic could not run." : aiDiagnostic.ok
      ? `${aiDiagnostic.providerLabel ?? "Provider"} · ${aiDiagnostic.model ?? "model"} · ${aiDiagnostic.runtimeMode}`
      : aiIssues.map((i) => i.message).join("; ").slice(0, 400),
    {
      enabled: Boolean(aiDiagnostic?.providerId),
      link: "/admin/settings#settings-ai-provider",
      lastFailureAt: aiDiagnostic && !aiDiagnostic.ok ? aiDiagnostic.generatedAt : stored["ai:provider"]?.lastFailureAt,
      lastSuccessAt: aiDiagnostic?.ok ? aiDiagnostic.generatedAt : stored["ai:provider"]?.lastSuccessAt,
      details: { provider: aiDiagnostic?.providerId ?? null, model: aiDiagnostic?.model ?? null, runtimeMode: aiDiagnostic?.runtimeMode ?? null, issueCount: aiIssues.length },
    },
  ));
  const aiRuntimeStored = stored["ai:runtime"];
  components.push(component(
    "ai:runtime", "AI", "AI live replies", "execution",
    incident ? "failing" : aiRuntimeStored?.status ?? (aiDiagnostic && !aiDiagnostic.ok ? "misconfigured" : "unknown"),
    incident ? `AI incident: ${incident.cause} — ${incident.affectedUsers} user(s) affected.` : aiRuntimeStored?.message ?? "No live reply outcome recorded yet.",
    {
      enabled: Boolean(aiDiagnostic?.providerId),
      link: "/admin/logs",
      updatedAt: aiRuntimeStored?.updatedAt ?? incident?.startedAt,
      lastSuccessAt: aiRuntimeStored?.lastSuccessAt,
      lastFailureAt: incident?.startedAt ?? aiRuntimeStored?.lastFailureAt,
      details: { affectedUsers: incident?.affectedUsers ?? 0 },
    },
  ));
  const copilotErrors = Number(agentCounts.ERROR ?? 0);
  components.push(component(
    "copilots", "AI", "Copilots", "execution",
    copilotErrors > 0 ? "failing" : agentTotal > 0 ? "ok" : "unknown",
    copilotErrors > 0 ? `${copilotErrors} copilot(s) in error.` : agentTotal > 0 ? `${agentTotal} copilot(s), none in error.` : "No copilots configured.",
    { link: "/admin/copilots", enabled: agentTotal > 0, details: { total: agentTotal, error: copilotErrors, paused: Number(agentCounts.PAUSED ?? 0), running: Number(agentCounts.RUNNING ?? 0) } },
  ));

  // Scheduler / worker
  const inProcessScheduler = shouldStartInProcessScheduler();
  const worker = stored["scheduler:worker"];
  const workerSignal = worker?.lastSuccessAt ?? worker?.lastFailureAt ?? worker?.updatedAt;
  const workerFresh = Boolean(workerSignal && Date.now() - Date.parse(workerSignal) <= TICK_FRESH_MS);
  const latestTickTime = latestTick?.createdAt ? new Date(latestTick.createdAt).getTime() : null;
  const logFresh = Boolean(latestTickTime !== null && Date.now() - latestTickTime <= TICK_FRESH_MS);
  const inProcessFresh = Boolean(latestTickTime !== null && Date.now() - latestTickTime <= IN_PROCESS_HEARTBEAT_FRESH_MS);
  const tickFresh = workerFresh || logFresh;
  let schedulerStatus: StageStatus = "unknown";
  let schedulerMessage = "Scheduler switch has not reported yet — the Worker sends its switch state on the next tick.";
  if (inProcessScheduler) {
    if (latestTickTime === null) {
      schedulerStatus = "unknown";
      schedulerMessage = "In-process scheduler is enabled; waiting for the first heartbeat.";
    } else if (inProcessFresh) {
      schedulerStatus = "ok";
      schedulerMessage = `In-process scheduler is running on this server; last heartbeat ${minuteLabel(new Date(latestTickTime).toISOString())}.`;
    } else {
      schedulerStatus = "failing";
      schedulerMessage = "In-process scheduler is enabled but no heartbeat arrived in the last 20 minutes.";
    }
  } else if (worker?.enabled === false || worker?.status === "disabled") {
    schedulerStatus = "disabled";
    schedulerMessage = worker.message || "Scheduler switch is OFF (SCHEDULER_TICK_ENABLED=false). Scheduled workflows will not start.";
  } else if (worker?.enabled === true || worker?.status === "ok" || worker?.status === "failing") {
    if (worker.status === "failing" && workerFresh) { schedulerStatus = "failing"; schedulerMessage = worker.message; }
    else if (worker.enabled === true && tickFresh) { schedulerStatus = "ok"; schedulerMessage = "Scheduler is ON and receiving ticks."; }
    else if (worker.enabled === true) { schedulerStatus = "failing"; schedulerMessage = "Scheduler is ON but no tick arrived in the last 5 minutes."; }
  }
  const latestTickIso = latestTickTime !== null ? new Date(latestTickTime).toISOString() : undefined;
  const workerUpdated = inProcessScheduler ? latestTickIso ?? worker?.updatedAt : worker?.updatedAt ?? latestTickIso;
  components.push(component(
    "scheduler:worker", "Automation", inProcessScheduler ? "In-process scheduler" : "Scheduler switch", "config", schedulerStatus, schedulerMessage,
    {
      enabled: inProcessScheduler ? true : worker?.enabled,
      link: "/admin/workflows",
      updatedAt: workerUpdated,
      lastSuccessAt: inProcessScheduler ? (inProcessFresh ? latestTickIso : undefined) : tickFresh ? latestTickIso : worker?.lastSuccessAt,
      lastFailureAt: schedulerStatus === "failing" ? (inProcessScheduler ? undefined : worker?.lastFailureAt) : undefined,
      details: { switch: inProcessScheduler ? "IN-PROCESS" : worker?.enabled === true ? "ON" : worker?.enabled === false ? "OFF" : "unknown", lastTick: latestTickIso ?? null },
    },
  ));
  const workflowsBlocked = schedulerStatus === "disabled" && activeScheduled > 0;
  const workflowStatus: StageStatus = workflowsBlocked ? "disabled" : failedRuns24h > 0 ? "failing" : workflowTotal > 0 ? "ok" : "unknown";
  components.push(component(
    "workflows", "Automation", "Workflow runs", "execution", workflowStatus,
    workflowsBlocked
      ? `Scheduler is OFF — ${activeScheduled} active scheduled workflow(s) will not start.`
      : failedRuns24h > 0
        ? `${failedRuns24h} failed/partial run(s) in the last 24 hours${latestFailedRun ? ` — ${latestFailedRun.workflow?.name}: ${latestFailedRun.error ?? "failed"}` : ""}.`
        : workflowTotal > 0 ? `${workflowTotal} workflow(s); no failed runs in the last 24 hours.` : "No workflows configured.",
    {
      link: "/admin/workflows",
      enabled: workflowTotal > 0,
      lastFailureAt: latestFailedRun?.startedAt?.toISOString?.(),
      details: { activeScheduled, activeTotal: Number(wfCounts.ACTIVE ?? 0), total: workflowTotal, failed24h: failedRuns24h, nextRunAt: nextWorkflow?.nextRunAt?.toISOString?.() ?? null, nextWorkflow: nextWorkflow?.name ?? null },
    },
  ));

  // Jobs / retention
  const dead = Number(jobCounts.DEAD_LETTER ?? 0);
  const retentionStored = stored["jobs:retention"];
  const jobTotal = Object.values(jobCounts).reduce((sum, n) => sum + n, 0);
  const jobStatus: StageStatus = dead > 0 ? "failing" : retentionStored?.status ?? (jobTotal > 0 ? "unknown" : "unknown");
  components.push(component(
    "jobs:retention", "Automation", "Daily retention jobs", "background", jobStatus,
    dead > 0 ? `${dead} dead-letter job(s)${latestDeadJob ? ` — ${latestDeadJob.jobKey}: ${latestDeadJob.error ?? "failed"}` : ""}.`
      : retentionStored?.message ?? (jobTotal > 0 ? "Job rows exist; no job tick outcome recorded yet." : "No job history recorded yet."),
    {
      link: "/admin/logs",
      lastFailureAt: latestDeadJob?.updatedAt?.toISOString?.() ?? retentionStored?.lastFailureAt,
      lastSuccessAt: retentionStored?.lastSuccessAt,
      details: { pending: Number(jobCounts.PENDING ?? 0), running: Number(jobCounts.RUNNING ?? 0), deadLetter: dead, success: Number(jobCounts.SUCCESS ?? 0) },
    },
  ));

  // Storage
  const storageStored = stored["storage:r2"];
  const storageStatus: StageStatus = !r2Configured ? "disabled" : storageStored?.status === "failing" ? "failing" : "ok";
  components.push(component(
    "storage:r2", "Storage", "Cloudflare R2 storage", "storage", storageStatus,
    !r2Configured ? "R2 is not configured — uploads, media and archive are unavailable." : storageStored?.status === "failing" ? storageStored.message : "R2 credentials are configured; no recorded upload failure.",
    { link: "/admin/settings", enabled: r2Configured, lastFailureAt: storageStored?.lastFailureAt, lastSuccessAt: storageStored?.lastSuccessAt },
  ));

  // Payments
  const stripeStored = stored["payments:stripe"];
  const ipayStored = stored["payments:ipay88"];
  const stripeEnabled = Boolean(payments?.[0].enabled);
  const ipayEnabled = Boolean(payments?.[1].enabled);
  components.push(component(
    "payments:stripe", "Payments", "Stripe webhook", "config",
    !stripeEnabled ? "disabled" : stripeStored?.status === "failing" ? "failing" : "ok",
    !stripeEnabled ? "Stripe is disabled or missing its secret key." : stripeStored?.status === "failing" ? stripeStored.message : "Stripe is enabled; callback signature/order checks are enforced.",
    { link: "/admin/settings", enabled: stripeEnabled, lastFailureAt: stripeStored?.lastFailureAt, lastSuccessAt: stripeStored?.lastSuccessAt, details: { pendingOrders } },
  ));
  components.push(component(
    "payments:ipay88", "Payments", "iPay88 callback", "config",
    !ipayEnabled ? "disabled" : ipayStored?.status === "failing" ? "failing" : "ok",
    !ipayEnabled ? "iPay88 is disabled or missing its merchant code/key." : ipayStored?.status === "failing" ? ipayStored.message : "iPay88 is enabled; signature/requery checks are enforced.",
    { link: "/admin/settings", enabled: ipayEnabled, lastFailureAt: ipayStored?.lastFailureAt, lastSuccessAt: ipayStored?.lastSuccessAt, details: { pendingOrders } },
  ));

  // Background hooks
  const backgrounds: [string, string, string][] = [
    ["background:chat_memory", "Chat memory consolidation", "/admin/data/memory"],
    ["background:chat_summary", "Chat summary refresh", "/admin/data/summaries"],
    ["background:view_counter", "View counters", "/admin/logs"],
    ["background:scheduler_bg", "Scheduler background runs", "/admin/workflows"],
  ];
  for (const [id, label, link] of backgrounds) {
    const raw = stored[id];
    const stale = raw?.status === "failing" && raw.lastFailureAt && Date.now() - Date.parse(raw.lastFailureAt) > FAILURE_WINDOW_MS;
    const row = stale ? null : raw;
    components.push(component(
      id, "Background", label, "background", row?.status ?? "unknown",
      row?.message ?? (stale ? "No recent failures recorded." : "No run outcome recorded yet."),
      { link, updatedAt: row?.updatedAt, lastSuccessAt: row?.lastSuccessAt, lastFailureAt: raw?.lastFailureAt, enabled: row?.enabled },
    ));
  }
  const turnstile = stored["integration:turnstile"];
  components.push(component(
    "integration:turnstile", "Platform", "Turnstile protection", "config", "disabled",
    "Turnstile is not wired yet (owner decision D7; final task).",
    { link: "/admin/settings", enabled: false },
  ));

  // Business-area components: show recent failures recorded through the central error boundary.
  const [blogPublished, newsPublished, sourcesActive] = contentCounts;
  const domains: [string, string, string, Record<string, string | number | boolean | null>][] = [
    ["domain:listings", "Listings, projects, areas, transactions and market data", "/admin/properties", {}],
    ["domain:agents", "Agents and applications", "/admin/agents", {}],
    ["domain:account", "Account and profile", "/account/profile", {}],
    ["domain:content", "Blog, news and sources", "/admin/blog", { blogPublished, newsPublished, sourcesActive }],
    ["domain:enquiries", "Enquiries and leads", "/admin/enquiries", {}],
    ["domain:appointments", "Appointments and calendar", "/admin/appointments", {}],
    ["domain:alerts", "Alerts and saved searches", "/admin/alerts", {}],
    ["domain:settings", "Admin settings", "/admin/settings", {}],
    ["domain:memory", "AI memory", "/admin/data/memory", {}],
    ["domain:knowledge", "Knowledge base", "/admin/data/knowledge", {}],
    ["domain:public-api", "Public API", "/admin/api", {}],
  ];
  for (const [id, label, link, details] of domains) {
    const row = storedDomain(stored, id);
    components.push(component(
      id, "Business areas", label, "execution",
      row?.status === "failing" || row?.status === "misconfigured" ? row.status : "ok",
      row?.status === "failing" || row?.status === "misconfigured" ? row.message : "No recent recorded failures.",
      { link, lastFailureAt: row?.lastFailureAt, lastSuccessAt: row?.lastSuccessAt, details },
    ));
  }

  components.push(component(
    "compliance:legal", "Compliance", "Legal approval and publication (D5)", "config", "disabled",
    "Legal/PDPA approval and publication remain a deferred final task (owner decision D5).",
    { link: "/admin/settings", enabled: false },
  ));
  components.push(component(
    "compliance:datasets", "Compliance", "Dataset governance (R9)", "config", "unknown",
    "Dataset export is gated by MODEL_TRAINING consent; remaining governance gaps are tracked in R9.",
    { link: "/admin/data/datasets" },
  ));

  const counts: Record<StageStatus, number> = { ok: 0, disabled: 0, misconfigured: 0, failing: 0, unknown: 0 };
  for (const item of components) counts[item.status] += 1;
  const overall: StageStatus = counts.failing > 0 ? "failing"
    : counts.misconfigured > 0 ? "misconfigured"
    : counts.ok > 0 ? "ok"
    : counts.disabled > 0 ? "disabled"
    : "unknown";

  return {
    overall,
    checkedAt: new Date().toISOString(),
    counts,
    components,
    ai: aiDiagnostic as AiConfigurationDiagnostic | null,
    incident: incident as AiIncident | null,
  };
}

/** Lightweight dependency summary for GET /api/health (no secret values, no per-row counts). */
export async function getDependencyHealth(): Promise<{
  database: "ok" | "failed";
  ai: "ok" | "misconfigured" | "unknown";
  storage: "ok" | "disabled";
  scheduler: StageStatus;
}> {
  let database: "ok" | "failed" = "ok";
  try {
    await db.$queryRaw`SELECT 1`;
  } catch {
    database = "failed";
  }
  const latestTick = database === "ok"
    ? await db.systemLog.findFirst({ where: { source: "scheduler", action: "tick" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }).catch(() => null)
    : null;
  const [diag, r2, stored] = await Promise.all([
    import("@/lib/ai/diagnostics").then((m) => m.getAiConfigurationDiagnostic()).catch(() => null),
    import("@/lib/storage/r2").then((m) => m.r2Configured()).catch(() => false),
    readComponentStatuses(),
  ]);
  const worker = stored["scheduler:worker"];
  let scheduler: StageStatus;
  if (shouldStartInProcessScheduler()) {
    const latestTickTime = latestTick?.createdAt ? new Date(latestTick.createdAt).getTime() : null;
    scheduler = latestTickTime === null ? "unknown" : Date.now() - latestTickTime <= IN_PROCESS_HEARTBEAT_FRESH_MS ? "ok" : "failing";
  } else {
    scheduler = worker?.enabled === false || worker?.status === "disabled" ? "disabled" : worker?.status ?? "unknown";
  }
  return {
    database,
    ai: !diag ? "unknown" : diag.ok ? "ok" : "misconfigured",
    storage: r2 ? "ok" : "disabled",
    scheduler,
  };
}
