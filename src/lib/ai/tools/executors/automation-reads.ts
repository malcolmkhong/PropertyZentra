/**
 * AI & automation reads (admin) — provider + usage overview, the copilot roster, workflows
 * with their run history, the approval queue and research sources. Lists are complete or
 * say how many rows exist ("showing 8 of 12"), and every row carries its key or id.
 */
import { db } from "@/lib/core/db";
import type { Prisma } from "@prisma/client";
import { describeAiSetupProblem, readAiConfig } from "@/lib/ai/runtime";
import { APPROVAL_TYPES, requesterNames } from "@/lib/approvals/approvals";
import { ACTION_STATES } from "@/lib/ai/assistants/types";
import { parseList } from "@/lib/core/format";
import { parseChoice } from "@/lib/services/service-utils";
import type { WorkflowStep } from "@/lib/services/workflows";
import { resolveWorkflow } from "./automation-config";
import { recordsData } from "./customer-reads";
import { argText, codeLabel, countText, limitArg, rejectUnknownArgs, whenText } from "./shared";
import type { ExecutorMap, ToolContext } from "./types";

function requireAdmin(ctx: ToolContext): void {
  if (ctx.role !== "ADMIN") throw new Error("Admin access required");
}

const money = (usd: number) => `US$${usd.toFixed(2)}`;
const stepsOf = (json: string) => parseList<WorkflowStep>(json).map((s) => s.agentKey).join(" → ") || "no steps";
const scheduleOf = (w: { trigger: string; intervalMinutes: number | null }) => (w.trigger === "SCHEDULE" ? `every ${w.intervalMinutes} min` : "manual");
/** AI-action titles were stored as "Update listing — requested by Aisha"; the list names the requester itself (NEW5). */
const withoutRequester = (title: string) => title.replace(/\s+—\s+requested by .+$/, "");
const runLength = (ms: number | null) => (ms === null ? "—" : ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60_000)} min`);

/**
 * Where an approval request came from: an assistant chat (its prepared changes — AI_ACTION — and the
 * drafts it created, submittedBy "ai_chat"), a copilot (submittedBy = copilot key) or a person (an
 * agent's or admin's own submission).
 */
const APPROVAL_ORIGINS = ["CHAT", "COPILOT", "PERSON"] as const;
type ApprovalOrigin = (typeof APPROVAL_ORIGINS)[number];
const ORIGIN_LABEL: Record<ApprovalOrigin, string> = { CHAT: "AI chat", COPILOT: "copilots", PERSON: "people" };
const APPROVAL_ORIGIN_WORDS: Record<string, string> = { AI_CHAT: "CHAT", ASSISTANT: "CHAT", AI_ASSISTANT: "CHAT", COPILOTS: "COPILOT", AGENT_RUN: "COPILOT", AUTOMATION: "COPILOT", WORKFLOW: "COPILOT", PEOPLE: "PERSON", HUMAN: "PERSON", USER: "PERSON", AGENT: "PERSON", ADMIN: "PERSON" };
const APPROVAL_TYPE_WORDS: Record<string, string> = { LISTING: "PROPERTY", LISTINGS: "PROPERTY", PROPERTIES: "PROPERTY", PROJECTS: "PROJECT", POST: "BLOG", BLOG_POST: "BLOG", BLOGS: "BLOG", ARTICLE: "NEWS", TRANSACTIONS: "TRANSACTION", MARKET: "MARKET_DATA", STATISTICS: "MARKET_DATA", AI: "AI_ACTION", CHAT: "AI_ACTION", ACTION: "AI_ACTION" };

function originOf(row: { type: string; submittedBy: string }, copilotKeys: string[]): ApprovalOrigin {
  if (row.type === "AI_ACTION" || row.submittedBy === "ai_chat") return "CHAT";
  return copilotKeys.includes(row.submittedBy) ? "COPILOT" : "PERSON";
}

function originWhere(origin: ApprovalOrigin, copilotKeys: string[]): Prisma.ApprovalWhereInput {
  const chat: Prisma.ApprovalWhereInput = { OR: [{ type: "AI_ACTION" }, { submittedBy: "ai_chat" }] };
  if (origin === "CHAT") return chat;
  return { NOT: chat, submittedBy: origin === "COPILOT" ? { in: copilotKeys } : { notIn: copilotKeys } };
}

export const automationReadExecutors: ExecutorMap = {
  async ai_config_read(_args, ctx) {
    requireAdmin(ctx);
    const [cfg, agents, usageAgg, pricedCalls, pending] = await Promise.all([
      readAiConfig(),
      db.aiAgent.findMany({ orderBy: { key: "asc" }, select: { key: true, name: true, status: true, costUsd: true, runCount: true, lastError: true } }),
      db.aiUsageLog.aggregate({ _sum: { totalTokens: true, costUsd: true }, _count: { _all: true } }),
      db.aiUsageLog.count({ where: { costUsd: { not: null } } }),
      db.approval.count({ where: { status: "PENDING" } }),
    ]);
    const providerLine = cfg.ready
      ? `AI provider: ${cfg.preset.vendor} (${cfg.preset.id}), model: ${cfg.model}, network access: ${cfg.network ? "on" : "off"}.`
      : describeAiSetupProblem(cfg);
    const calls = usageAgg._count._all;
    const costLine = pricedCalls === calls
      ? `known cost ${money(usageAgg._sum.costUsd ?? 0)}`
      : `known cost ${money(usageAgg._sum.costUsd ?? 0)} for ${pricedCalls} of ${calls} call(s) — the price of the other calls is unknown to the platform, so the real spend at the provider is higher`;
    return {
      summary: `${providerLine} Usage ledger: ${calls} call(s), ${usageAgg._sum.totalTokens ?? 0} tokens, ${costLine}. Copilots (all ${agents.length}): ${agents.map((a) => `${a.name} (${a.key}) ${codeLabel(a.status)}`).join(", ")}. Pending approvals: ${pending}.`,
      table: { columns: ["Copilot", "Status", "Runs", "Cost"], rows: agents.map((a) => [a.name, a.lastError ? `${codeLabel(a.status)} — ${a.lastError.slice(0, 60)}` : codeLabel(a.status), a.runCount, money(a.costUsd)]) },
      link: "/admin/ai",
    };
  },

  async copilots_list(_args, ctx) {
    requireAdmin(ctx);
    const agents = await db.aiAgent.findMany({ orderBy: { key: "asc" } });
    return {
      summary: `All ${agents.length} copilot(s):\n${agents.map((a, i) => `${i + 1}. ${a.name} (key ${a.key}, ${codeLabel(a.type)}) — ${codeLabel(a.status)}; model ${a.model || "platform default"}; ${a.runCount} run(s): ${a.successCount} ok, ${a.failureCount} failed; last run ${whenText(a.lastRunAt)}; cost ${money(a.costUsd)} of ${money(a.costLimitUsd)} limit${a.params ? `; run params ${a.params}` : ""}${a.instructions ? "; has standing instructions" : ""}${a.lastError ? `; last error "${a.lastError.slice(0, 120)}"` : ""}`).join("\n")}`,
      table: { columns: ["Copilot", "Key", "Status", "Runs", "Last run"], rows: agents.map((a) => [a.name, a.key, codeLabel(a.status), a.runCount, whenText(a.lastRunAt)]) },
      link: "/admin/copilots",
    };
  },

  async workflows_list(args, ctx) {
    requireAdmin(ctx);
    rejectUnknownArgs(args, ["status"]);
    const status = parseChoice(args.status, ["ACTIVE", "PAUSED"], "status", { RUNNING: "ACTIVE", ENABLED: "ACTIVE", DISABLED: "PAUSED", STOPPED: "PAUSED" });
    const workflows = await db.workflow.findMany({
      where: status ? { status } : undefined,
      orderBy: { name: "asc" },
      include: { runs: { orderBy: { startedAt: "desc" }, take: 1, select: { id: true, status: true, startedAt: true, summary: true } }, _count: { select: { runs: true } } },
    });
    return {
      summary: workflows.length
        ? `All ${workflows.length} workflow(s)${status ? ` with status ${codeLabel(status)}` : ""}, by name:\n${workflows.map((w, i) => {
          const last = w.runs[0];
          return `${i + 1}. "${w.name}" — ${codeLabel(w.status)}, ${scheduleOf(w)}${w.nextRunAt && w.status === "ACTIVE" ? `, next run ${whenText(w.nextRunAt)}` : ""}; steps ${stepsOf(w.steps)}; approval ${w.requireApproval ? "required" : "not required"}; ${w._count.runs} run(s)${last ? `, last ${codeLabel(last.status)} ${whenText(last.startedAt)} (${last.summary ?? "no summary"})` : ""} · id ${w.id}`;
        }).join("\n")}`
        : `No workflows${status ? ` with status ${codeLabel(status)}` : ""}.`,
      table: { columns: ["Workflow", "Status", "Schedule", "Last run"], rows: workflows.map((w) => [w.name, codeLabel(w.status), scheduleOf(w), w.runs[0] ? `${codeLabel(w.runs[0].status)} ${whenText(w.runs[0].startedAt)}` : "never"]) },
      link: "/admin/workflows",
    };
  },

  async workflow_get(args, ctx) {
    requireAdmin(ctx);
    rejectUnknownArgs(args, ["id", "name", "runs"]);
    const ref = argText(args, "id") ?? argText(args, "name");
    if (!ref) throw new Error("id (workflow id or name) is required");
    const workflow = await resolveWorkflow(ref);
    const take = Math.min(20, Math.max(1, Number(args.runs) || 5));
    const [total, runs] = await Promise.all([
      db.workflowRun.count({ where: { workflowId: workflow.id } }),
      db.workflowRun.findMany({ where: { workflowId: workflow.id }, orderBy: { startedAt: "desc" }, take }),
    ]);
    const lastLog = runs[0] ? parseList<{ level: string; agentKey: string; message: string }>(runs[0].logs).slice(-8) : [];
    return {
      summary: [
        `Workflow "${workflow.name}" (id ${workflow.id}): ${codeLabel(workflow.status)}, ${scheduleOf(workflow)}${workflow.nextRunAt ? `, next run ${whenText(workflow.nextRunAt)}` : ""}, last run ${whenText(workflow.lastRunAt)}.`,
        `${workflow.description ? `Description: ${workflow.description}. ` : ""}Steps: ${stepsOf(workflow.steps)}. Sources: ${parseList<string>(workflow.sourceNames).join(", ") || "none"}. Approval ${workflow.requireApproval ? "required" : "not required"}, timeout ${workflow.timeoutMinutes} min, ${workflow.maxRetries} retr${workflow.maxRetries === 1 ? "y" : "ies"}.`,
        runs.length ? `Runs, newest first (${countText(runs.length, total, "run(s)")}):` : "It has never run.",
        ...runs.map((r, i) => `${i + 1}. ${codeLabel(r.status)} (${codeLabel(r.trigger)}) started ${whenText(r.startedAt)}, took ${runLength(r.durationMs)}, ${r.itemsCreated} item(s): ${r.summary ?? "—"}${r.error ? `; error: ${r.error}` : ""} · run id ${r.id}`),
        ...(lastLog.length ? [`Latest run journal (last ${lastLog.length} lines): ${lastLog.map((l) => `[${l.level}] ${l.agentKey}: ${l.message}`).join(" | ")}`] : []),
      ].join("\n"),
      table: runs.length ? { columns: ["Status", "Started", "Duration", "Items", "Summary"], rows: runs.map((r) => [codeLabel(r.status), whenText(r.startedAt), runLength(r.durationMs), r.itemsCreated, r.summary ?? "—"]) } : undefined,
      link: "/admin/workflows",
    };
  },

  async approvals_list(args, ctx) {
    requireAdmin(ctx);
    rejectUnknownArgs(args, ["status", "type", "origin", "sort", "limit"]);
    // every state of the action lifecycle (PROPOSED = a chat card not submitted yet; CANCELLED = cancelled / withdrawn), or ALL
    const status = parseChoice(args.status, [...ACTION_STATES, "ALL"], "status", { WAITING: "PENDING", DONE: "APPROVED", DENIED: "REJECTED", DRAFT: "PROPOSED", CANCELED: "CANCELLED", WITHDRAWN: "CANCELLED", PENDING_REVIEW: "PENDING", ANY: "ALL", EVERY: "ALL" }) ?? "PENDING";
    const type = parseChoice(args.type, APPROVAL_TYPES, "type", APPROVAL_TYPE_WORDS);
    const origin = parseChoice(args.origin, APPROVAL_ORIGINS, "origin", APPROVAL_ORIGIN_WORDS) as ApprovalOrigin | null;
    const oldestFirst = parseChoice(args.sort, ["NEWEST", "OLDEST"], "sort", { LATEST: "NEWEST", NEW: "NEWEST", OLD: "OLDEST", FIRST: "OLDEST" }) === "OLDEST";
    const copilotKeys = (await db.aiAgent.findMany({ select: { key: true } })).map((c) => c.key);
    const statusWhere: Prisma.ApprovalWhereInput = status === "ALL" ? {} : { status };
    const where: Prisma.ApprovalWhereInput = { AND: [statusWhere, type ? { type } : {}, origin ? originWhere(origin, copilotKeys) : {}] };
    const [total, items, byStatus, byTypeAndRequester] = await Promise.all([
      db.approval.count({ where }),
      db.approval.findMany({ where, orderBy: { requestedAt: oldestFirst ? "asc" : "desc" }, take: limitArg(args, 10, 30), select: { id: true, type: true, title: true, status: true, submittedBy: true, requestedAt: true, notes: true, outcome: true } }),
      db.approval.groupBy({ by: ["status"], _count: { _all: true } }),
      db.approval.groupBy({ by: ["type", "submittedBy"], where: statusWhere, _count: { _all: true } }),
    ]);
    const names = await requesterNames(items.map((a) => a.submittedBy));
    const scope = status === "ALL" ? "All statuses" : codeLabel(status);
    const counted = byTypeAndRequester.reduce((sum, g) => sum + g._count._all, 0);
    const tally = (keyOf: (g: (typeof byTypeAndRequester)[number]) => string) => {
      const counts = new Map<string, number>();
      for (const g of byTypeAndRequester) counts.set(keyOf(g), (counts.get(keyOf(g)) ?? 0) + g._count._all);
      return [...counts].sort((a, b) => b[1] - a[1]).map(([key, n]) => `${key} ${n}`).join(", ");
    };
    const filters = [type ? `type ${codeLabel(type)}` : "", origin ? `from ${ORIGIN_LABEL[origin]}` : ""].filter(Boolean).join(", ");
    return {
      summary: [
        `Approval Center, every request by status: ${byStatus.map((g) => `${codeLabel(g.status)} ${g._count._all}`).join(", ") || "empty"}.`,
        counted ? `${scope} (${counted}) by type: ${tally((g) => codeLabel(g.type))}. By origin: ${tally((g) => ORIGIN_LABEL[originOf(g, copilotKeys)])} (AI chat = every AI action — a change prepared in an assistant chat, so the same requests as type AI action, never counted twice — plus drafts the assistant created; copilots = background AI workers; people = agents' and admins' own submissions).` : `${scope}: none.`,
        `${scope}${filters ? `, ${filters}` : ""}, ${oldestFirst ? "oldest" : "newest"} first: ${countText(items.length, total, "request(s)")}${items.length ? ":" : "."}`,
        ...items.map((a, i) => `${i + 1}. ${codeLabel(a.type)}: ${withoutRequester(a.title)} — ${status === "ALL" ? `${codeLabel(a.status)}, ` : ""}requested by ${names[a.submittedBy]}, ${whenText(a.requestedAt)}${a.notes ? `; notes: ${a.notes.slice(0, 160)}` : ""}${a.outcome && a.status !== "PENDING" ? `; outcome: ${a.outcome.slice(0, 200)}` : ""} · id ${a.id}`),
      ].join("\n"),
      table: items.length ? { columns: ["Type", "Title", "Status", "Requested by"], rows: items.map((a) => [codeLabel(a.type), withoutRequester(a.title), codeLabel(a.status), names[a.submittedBy]]) } : undefined,
      // the rows as the record-list block shows them (never sent to the model)
      data: recordsData("approval", total, items.map((a) => ({
        id: a.id, title: withoutRequester(a.title), type: a.type, status: a.status, person: names[a.submittedBy] ?? null, when: whenText(a.requestedAt), at: a.requestedAt.toISOString(),
        outcome: a.outcome && a.status !== "PENDING" ? a.outcome.slice(0, 200) : null,
      }))),
      link: "/admin/approvals",
    };
  },

  async sources_list(_args, ctx) {
    requireAdmin(ctx);
    const sources = await db.researchSource.findMany({ orderBy: { name: "asc" }, select: { name: true, type: true, method: true, status: true, accessLevel: true, recordsCollected: true, feedUrl: true, lastCheckedAt: true } });
    return {
      summary: `All ${sources.length} research source(s), by name (the name is the source's id): ${sources.map((s) => `${s.name} [${codeLabel(s.status)}, ${codeLabel(s.type)}/${s.method}${s.feedUrl ? ", has feed" : ""}, checked ${whenText(s.lastCheckedAt)}]`).join("; ")}.`,
      table: { columns: ["Source", "Type", "Access", "Status", "Records"], rows: sources.map((s) => [s.name, codeLabel(s.type), codeLabel(s.accessLevel), codeLabel(s.status), s.recordsCollected]) },
      link: "/admin/sources",
    };
  },
};
