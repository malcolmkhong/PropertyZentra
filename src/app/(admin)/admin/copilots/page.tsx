import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { getPlatformModelSummary } from "@/lib/ai/provider-config";
import { AgentsManager } from "./_components/agents-manager";

export const metadata: Metadata = {
  title: "Copilot",
  description: "Configure and operate the PropertyZentra research and content copilots.",
};
export const dynamic = "force-dynamic";

export default async function AdminCopilotsPage() {
  const [agents, modelSummary] = await Promise.all([
    db.aiAgent.findMany({ orderBy: { createdAt: "asc" } }),
    getPlatformModelSummary(),
  ]);

  const items = agents.map((agent) => ({
    key: agent.key,
    name: agent.name,
    type: agent.type,
    description: agent.description,
    instructions: agent.instructions,
    model: agent.model,
    params: agent.params,
    status: agent.status,
    costLimitUsd: agent.costLimitUsd,
    tokensUsed: agent.tokensUsed,
    costUsd: agent.costUsd,
    runCount: agent.runCount,
    successCount: agent.successCount,
    failureCount: agent.failureCount,
    lastRunAt: agent.lastRunAt ? agent.lastRunAt.toISOString() : null,
    lastError: agent.lastError,
  }));

  return <AgentsManager initialItems={items} modelOptions={modelSummary.options} platformModel={modelSummary.platformModel} />;
}
