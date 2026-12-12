/**
 * AI & automation actions — run / cancel copilots and workflows, decide approvals and check
 * research sources (reads: automation-reads.ts; configuration writes: automation-config.ts).
 * Background runs report what really happened: the items the copilot reported, the approvals
 * that were actually created during the run, and the warnings from its journal.
 */
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { isWorkflowRunning, requestWorkflowCancel, startWorkflowRun } from "@/lib/automation/engine";
import { runAgent, type RunLog } from "@/lib/automation/copilots";
import { runOneSourceCheck } from "@/lib/automation/research";
import { notifyUser } from "@/lib/notifications/notify";
import { postToChat } from "@/lib/ai/chat-posts";
import { resolveApproval } from "@/lib/approvals/approvals";
import { parseList, parseObj } from "@/lib/core/format";
import { resolveCopilot, resolveWorkflow } from "./automation-config";
import { argText, auditAi, preflightPassed } from "./shared";
import type { ToolContext, ExecutorMap } from "./types";
import { errorMessage } from "@/lib/core/api-client";
import { randomUUID } from "crypto";
import { runToolData } from "@/components/genui/blocks/run-progress/spec";
import { copilotStart, finishedRun, phaseOfWorkflowStatus, withCancelRequested, withJournal, withWorkflowProgress, workflowStart } from "@/components/genui/blocks/run-progress/progress";
import { closeRunBlock, createRunBlockWriter, liveRunWriter, type RunBlockWriter } from "@/components/genui/blocks/run-progress/run-writer";

/**
 * Post the outcome of a background run into the requester's chat (when there is one) and
 * notifications. `run`: the run's progress block (meta.blockRef = the run's owner ref, blockId when
 * the final block write landed) so the dock can show the post as a quiet line under the card.
 */
async function announceRunResult(ctx: ToolContext, tool: string, title: string, content: string, link: string, run?: { ref: string; blockId: string | null }): Promise<void> {
  await postToChat(ctx.sessionId, content, {
    tools: [{ tool, title, output: content, link, pending: false }],
    ...(run ? { blockRef: run.ref, ...(run.blockId ? { blockId: run.blockId } : {}) } : {}),
  });
  await notifyUser(ctx.userId, title, content, link, "SYSTEM");
}

type RunFacts = { text: string; approvals: string; warnings: number };

/** What a finished run really left behind: approvals created since it started, and its journal warnings. */
async function runFacts(startedAt: Date, logs: RunLog[]): Promise<RunFacts> {
  const created = await db.approval.groupBy({ by: ["type"], where: { requestedAt: { gte: startedAt }, source: "AI_AGENT", type: { not: "AI_ACTION" } }, _count: { _all: true } });
  const approvals = created.length ? created.map((g) => `${g._count._all} ${g.type.toLowerCase().replace("_", " ")}`).join(", ") : "none";
  const issues = logs.filter((l) => l.level !== "INFO");
  const notes = issues.slice(0, 3).map((l) => l.message.slice(0, 140));
  const text = `New in the Approval Center: ${approvals}.${issues.length ? ` ${issues.length} warning(s)/error(s), e.g. ${notes.join("; ")}.` : " No warnings."}`;
  return { text, approvals, warnings: issues.length };
}

/** A run journal that reports every new line (a copilot's progress). */
function observedLogs(onChange: (logs: RunLog[]) => void): RunLog[] {
  const logs: RunLog[] = [];
  const append = logs.push.bind(logs);
  logs.push = (...entries: RunLog[]) => {
    const length = append(...entries);
    onChange(logs);
    return length;
  };
  return logs;
}

/** Copilot names of workflow steps (labels of the progress card). */
async function copilotNames(keys: string[]): Promise<Map<string, string>> {
  if (keys.length === 0) return new Map();
  const agents = await db.aiAgent.findMany({ where: { key: { in: keys } }, select: { key: true, name: true } }).catch((): { key: string; name: string }[] => []);
  return new Map(agents.map((agent): [string, string] => [agent.key, agent.name]));
}

export const automationExecutors: ExecutorMap = {
  async agent_run(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const key = argText(args, "key");
    if (!key) throw new Error("copilot key is required");
    const agent = await resolveCopilot(key);
    if (agent.status === "PAUSED") throw new Error(`Copilot ${agent.name} is paused — resume it first`);
    if (agent.status === "RUNNING") throw new Error(`Copilot ${agent.name} is already running`);
    if (agent.costUsd >= agent.costLimitUsd) throw new Error(`Copilot ${agent.name} reached its cost limit (US$${agent.costLimitUsd})`);
    if (ctx.dryRun) return preflightPassed({ target: { label: `Copilot ${agent.name}`, href: "/admin/copilots" } });
    const startedAt = new Date();
    // the run owns its progress block in the chat (run-progress, owner {kind:"run", ref}); copilots have no run row, so a token names it
    const runRef = `cop_${randomUUID().replace(/-/g, "").slice(0, 20)}`;
    const writer = createRunBlockWriter(runRef, copilotStart({ ref: runRef, name: agent.name || agent.key, startedAt }));
    const logs = observedLogs((journal) => writer.progress((props) => withJournal(props, journal)));
    // same run parameters as "Run now" in Admin → Copilots (the Configure dialog's saved params)
    const params = parseObj<Record<string, unknown>>(agent.params, {});
    runAgent(agent.key, params, logs)
      .then(async (items) => {
        const facts = await runFacts(startedAt, logs);
        await db.systemLog.create({ data: { level: "INFO", source: agent.key, action: "copilot_run", message: `Copilot "${agent.name}" run via AI assistant finished: ${items} item(s) reported. ${facts.text}`, meta: JSON.stringify({ logs: logs.slice(-60) }) } }).catch(() => {});
        const blockId = await writer.finish((props) => finishedRun(props, { phase: "success", finishedAt: new Date(), items, approvals: facts.approvals, warnings: facts.warnings, logs }));
        await announceRunResult(ctx, "agent_run", `Copilot "${agent.name}" finished`, `Copilot "${agent.name}" finished: it reported ${items} item(s). ${facts.text} The run journal is in Admin → Logs.`, "/admin/copilots", { ref: writer.ref, blockId });
      })
      .catch(async (e) => {
        const facts = await runFacts(startedAt, logs).catch(() => null);
        await db.systemLog.create({ data: { level: "ERROR", source: agent.key, action: "copilot_run", message: `Copilot "${agent.name}" run via AI assistant failed: ${errorMessage(e, "unknown error")}`, meta: JSON.stringify({ logs: logs.slice(-60) }) } }).catch(() => {});
        const blockId = await writer.finish((props) => finishedRun(props, { phase: "failed", finishedAt: new Date(), error: errorMessage(e, "unknown error"), ...(facts ? { approvals: facts.approvals, warnings: facts.warnings } : {}), logs }));
        await announceRunResult(ctx, "agent_run", `Copilot "${agent.name}" failed`, `Copilot "${agent.name}" failed: ${errorMessage(e, "unknown error")}. ${facts?.text ?? ""}`, "/admin/copilots", { ref: writer.ref, blockId });
      });
    await auditLog({ source: "ai_chat", action: "agent_run", message: `Copilot "${agent.key}" started via AI assistant by ${ctx.userName}` });
    return { summary: `Copilot "${agent.name}" started in the background. Its result will be posted in this chat and in your notifications when it finishes.`, data: runToolData(writer.snapshot()), link: "/admin/copilots", running: true };
  },

  async workflow_run(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const ref = argText(args, "id") ?? argText(args, "name");
    if (!ref) throw new Error("workflow id or name is required");
    const workflow = await resolveWorkflow(ref);
    if (workflow.status !== "ACTIVE") throw new Error(`Workflow "${workflow.name}" is paused — resume it first`);
    if (isWorkflowRunning(workflow.id)) throw new Error(`Workflow "${workflow.name}" is already running — wait for the current run to finish`);
    if (ctx.dryRun) return preflightPassed({ target: { label: `Workflow ${workflow.name}`, href: "/admin/workflows" } });
    const startedAt = new Date();
    const stepKeys = parseList<{ agentKey: string }>(workflow.steps).map((step) => step.agentKey).filter((key): key is string => typeof key === "string" && key.length > 0);
    const names = await copilotNames(stepKeys);
    // the run owns its progress block in the chat (run-progress, owner {kind:"run", ref: runId}); the engine reports
    // every step change (it may do so before startWorkflowRun returns, so the writer is made on first use)
    let writer: RunBlockWriter | undefined;
    const writerFor = (runId: string) =>
      (writer ??= createRunBlockWriter(runId, workflowStart({ runId, name: workflow.name, startedAt, steps: stepKeys.map((key) => ({ key, label: names.get(key) ?? key })) })));
    const { runId, done } = await startWorkflowRun(workflow.id, "MANUAL", {
      onProgress: (progress) => writerFor(progress.runId).progress((props) => withWorkflowProgress(props, progress)),
    });
    const runWriter = writerFor(runId);
    // runs in the background; the outcome is posted back into this chat and the notifications
    done
      .then(async (run) => {
        const logs = parseList<RunLog>((await db.workflowRun.findUnique({ where: { id: runId }, select: { logs: true } }))?.logs);
        const facts = await runFacts(startedAt, logs);
        const blockId = await runWriter.finish((props) =>
          finishedRun(props, { phase: phaseOfWorkflowStatus(run.status), finishedAt: new Date(), items: run.itemsCreated, summary: run.summary, error: run.error, approvals: facts.approvals, warnings: facts.warnings, logs }),
        );
        await announceRunResult(ctx, "workflow_run", `Workflow "${workflow.name}" ${run.status.toLowerCase()}`, `Workflow "${workflow.name}" run ${run.status}: ${run.summary}.${run.error ? ` First error: ${run.error}.` : ""} ${facts.text} Run history: Admin → Workflows.`, "/admin/workflows", { ref: runId, blockId });
      })
      .catch(async (e) => {
        const blockId = await runWriter.finish((props) => finishedRun(props, { phase: "failed", finishedAt: new Date(), error: errorMessage(e, "unknown error") }));
        await announceRunResult(ctx, "workflow_run", `Workflow "${workflow.name}" failed`, `Workflow "${workflow.name}" failed: ${errorMessage(e, "unknown error")}`, "/admin/workflows", { ref: runId, blockId });
      });
    await auditLog({ source: "ai_chat", action: "workflow_run", message: `Workflow "${workflow.name}" started via AI assistant by ${ctx.userName}`, meta: { workflowId: workflow.id, runId } });
    return { summary: `Workflow "${workflow.name}" started in the background. Its result will be posted in this chat and in your notifications when it finishes; it can be cancelled while it runs.`, data: runToolData(runWriter.snapshot()), link: "/admin/workflows", running: true };
  },

  async approval_decide(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const approvalId = argText(args, "approvalId");
    const action = argText(args, "action")?.toUpperCase();
    if (!approvalId || (action !== "APPROVE" && action !== "REJECT")) throw new Error("approvalId and action (APPROVE|REJECT) are required");
    if (ctx.dryRun) {
      const approval = await db.approval.findUnique({ where: { id: approvalId }, select: { title: true, status: true } });
      if (!approval) throw new Error(`Approval "${approvalId}" not found`);
      if (approval.status !== "PENDING") throw new Error(`That request was already decided (${approval.status.toLowerCase()})`);
      return preflightPassed({ target: { label: approval.title, href: "/admin/approvals" }, before: { status: approval.status } });
    }
    const result = await resolveApproval({ approvalId, action, notes: argText(args, "notes"), resolver: ctx.userName });
    const outcome = result.status === "FAILED" ? "Approved, but carrying it out failed — it is marked FAILED in the Approval Center. " : "";
    return { summary: `${outcome}${result.summary}`, link: "/admin/approvals" };
  },

  async source_check(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const name = argText(args, "name");
    if (!name) throw new Error("source name is required");
    if (ctx.dryRun) {
      if (!(await db.researchSource.findUnique({ where: { name }, select: { name: true } }))) throw new Error(`Research source "${name}" not found`);
      return preflightPassed({ target: { label: `Source ${name}`, href: "/admin/sources" } });
    }
    const result = await runOneSourceCheck(name);
    return { summary: `Source "${name}" is ${result.reachable ? "reachable" : "unreachable"} (status ${result.status}).`, link: "/admin/sources" };
  },

  async run_cancel(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const id = argText(args, "id");
    if (!id) throw new Error("workflow id, name or run id is required");
    const run = await db.workflowRun.findUnique({ where: { id }, select: { id: true, workflowId: true } });
    const workflow = run ? await db.workflow.findUnique({ where: { id: run.workflowId } }) : await resolveWorkflow(id);
    if (!workflow) throw new Error(`Workflow or run "${id}" not found`);
    if (ctx.dryRun) {
      const running = isWorkflowRunning(workflow.id) || (await db.workflowRun.count({ where: { workflowId: workflow.id, status: "RUNNING" } })) > 0;
      if (!running) throw new Error(`Workflow "${workflow.name}" is not running — there is nothing to cancel`);
      return preflightPassed({ target: { label: `Workflow ${workflow.name}`, href: "/admin/workflows" } });
    }
    const outcome = await requestWorkflowCancel(run?.id ?? workflow.id);
    if (outcome.state === "NOT_RUNNING") {
      return { summary: `Workflow "${workflow.name}" has no running execution — nothing to cancel.`, link: "/admin/workflows" };
    }
    await auditAi(ctx, "workflow_cancel", `Cancel requested for workflow "${workflow.name}" (${outcome.state})`, { workflowId: workflow.id, runId: outcome.runId ?? null, state: outcome.state });
    // the run's progress card in a chat: "Cancelling…" while the current step finishes, or closed now for a stale run
    if (outcome.state === "REQUESTED") {
      const runningId = run?.id ?? (await db.workflowRun.findFirst({ where: { workflowId: workflow.id, status: "RUNNING" }, orderBy: { startedAt: "desc" }, select: { id: true } }).catch(() => null))?.id;
      if (runningId) liveRunWriter(runningId)?.progress(withCancelRequested);
    } else if (outcome.runId) {
      await closeRunBlock(outcome.runId, { phase: "cancelled", finishedAt: new Date(), summary: "Cancelled (stale run)" });
    }
    return {
      summary:
        outcome.state === "REQUESTED"
          ? `Cancellation requested for "${workflow.name}": the current step finishes, the remaining steps are skipped and the run is marked CANCELLED.`
          : `"${workflow.name}" had a stale RUNNING record (not executing on this server); it is now marked CANCELLED.`,
      link: "/admin/workflows",
    };
  },
};
