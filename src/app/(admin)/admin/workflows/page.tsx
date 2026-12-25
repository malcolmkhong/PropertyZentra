/**
 * [INPUT]: depends on Prisma workflows/copilots/sources and collectSystemStatus()
 * [OUTPUT]: renders /admin/workflows with the current scheduler component status passed to WorkflowsManager
 * [POS]: admin workflows page; makes scheduler OFF/unknown/failing visible above the workflow table
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { WorkflowsManager } from "./_components/workflows-manager";
import { collectSystemStatus } from "@/lib/core/pipeline-status";

export const metadata: Metadata = {
  title: "Workflows",
  description: "Configure multi-agent research workflows, schedules and approval routing.",
};
export const dynamic = "force-dynamic";

export default async function AdminWorkflowsPage() {
  const [workflows, agents, sources, system] = await Promise.all([
    db.workflow.findMany({
      orderBy: { createdAt: "asc" },
      include: { runs: { orderBy: { startedAt: "desc" }, take: 5 }, _count: { select: { runs: true } } },
    }),
    db.aiAgent.findMany({ select: { key: true, name: true }, orderBy: { createdAt: "asc" } }),
    db.researchSource.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
    collectSystemStatus(),
  ]);
  const scheduler = system.components.find((item) => item.id === "scheduler:worker");

  const items = workflows.map((workflow) => ({
    id: workflow.id,
    name: workflow.name,
    description: workflow.description,
    trigger: workflow.trigger,
    intervalMinutes: workflow.intervalMinutes,
    status: workflow.status,
    requireApproval: workflow.requireApproval,
    timeoutMinutes: workflow.timeoutMinutes,
    maxRetries: workflow.maxRetries,
    steps: workflow.steps,
    sourceNames: workflow.sourceNames,
    lastRunAt: workflow.lastRunAt ? workflow.lastRunAt.toISOString() : null,
    nextRunAt: workflow.nextRunAt ? workflow.nextRunAt.toISOString() : null,
    createdAt: workflow.createdAt.toISOString(),
    runs: workflow.runs.map((run) => ({
      id: run.id,
      status: run.status,
      trigger: run.trigger,
      startedAt: run.startedAt.toISOString(),
      finishedAt: run.finishedAt ? run.finishedAt.toISOString() : null,
      durationMs: run.durationMs,
      itemsCreated: run.itemsCreated,
      summary: run.summary,
      error: run.error,
    })),
    _count: workflow._count,
  }));

  return (
    <WorkflowsManager
      initialItems={items}
      agentOptions={agents}
      sourceOptions={sources.map((source) => source.name)}
      schedulerStatus={scheduler?.status ?? "unknown"}
      schedulerMessage={scheduler?.message ?? "Scheduler switch has not reported yet."}
    />
  );
}
