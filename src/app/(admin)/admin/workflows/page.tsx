import type { Metadata } from "next";
import { db } from "@/lib/db";
import { WorkflowsManager } from "./_components/workflows-manager";

export const metadata: Metadata = {
  title: "Workflows",
  description: "Configure multi-agent research workflows, schedules and approval routing.",
};
export const dynamic = "force-dynamic";

export default async function AdminWorkflowsPage() {
  const [workflows, agents, sources] = await Promise.all([
    db.workflow.findMany({
      orderBy: { createdAt: "asc" },
      include: { runs: { orderBy: { startedAt: "desc" }, take: 5 } },
    }),
    db.aiAgent.findMany({ select: { key: true, name: true }, orderBy: { createdAt: "asc" } }),
    db.researchSource.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
  ]);

  const items = workflows.map((w) => ({
    id: w.id,
    name: w.name,
    description: w.description,
    trigger: w.trigger,
    intervalMinutes: w.intervalMinutes,
    status: w.status,
    requireApproval: w.requireApproval,
    timeoutMinutes: w.timeoutMinutes,
    maxRetries: w.maxRetries,
    steps: w.steps,
    sourceNames: w.sourceNames,
    lastRunAt: w.lastRunAt ? w.lastRunAt.toISOString() : null,
    nextRunAt: w.nextRunAt ? w.nextRunAt.toISOString() : null,
    createdAt: w.createdAt.toISOString(),
    runs: w.runs.map((r) => ({
      id: r.id,
      status: r.status,
      trigger: r.trigger,
      startedAt: r.startedAt.toISOString(),
      finishedAt: r.finishedAt ? r.finishedAt.toISOString() : null,
      durationMs: r.durationMs,
      itemsCreated: r.itemsCreated,
      summary: r.summary,
      error: r.error,
    })),
  }));

  return (
    <WorkflowsManager
      initialItems={items}
      agentOptions={agents}
      sourceOptions={sources.map((s) => s.name)}
    />
  );
}
