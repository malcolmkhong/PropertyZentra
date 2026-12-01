import type { Metadata } from "next";
import { db } from "@/lib/db";
import { getPlatformModelSummary } from "@/lib/ai/provider-config";
import { AgentsManager } from "./_components/agents-manager";

export const metadata: Metadata = {
  title: "Copilot",
  description: "Configure and operate the RumahIQ research and content copilots.",
};
export const dynamic = "force-dynamic";

export default async function AdminAiAgentsPage() {
  const [agents, modelSummary] = await Promise.all([
    db.aiAgent.findMany({ orderBy: { createdAt: "asc" } }),
    getPlatformModelSummary(),
  ]);

  const items = agents.map((a) => ({
    key: a.key,
    name: a.name,
    type: a.type,
    description: a.description,
    instructions: a.instructions,
    model: a.model,
    params: a.params,
    status: a.status,
    costLimitUsd: a.costLimitUsd,
    tokensUsed: a.tokensUsed,
    costUsd: a.costUsd,
    runCount: a.runCount,
    successCount: a.successCount,
    failureCount: a.failureCount,
    lastRunAt: a.lastRunAt ? a.lastRunAt.toISOString() : null,
    lastError: a.lastError,
  }));

  return <AgentsManager initialItems={items} modelOptions={modelSummary.options} platformModel={modelSummary.platformModel} />;
}
