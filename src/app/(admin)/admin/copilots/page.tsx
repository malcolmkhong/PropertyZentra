import type { Metadata } from "next";
import { db } from "@/lib/db";
import {
  cacheForProvider,
  parseAiModelsCache,
  resolveAiProvider,
  type AiModelInfo,
} from "@/lib/ai-providers";
import { AgentsManager } from "./_components/agents-manager";

export const metadata: Metadata = {
  title: "Copilot",
  description: "Configure and operate the RumahIQ research and content copilots.",
};
export const dynamic = "force-dynamic";

/**
 * Resolve the model list offered in copilot Configure dialogs from the
 * platform AI provider settings — the same list the Settings → AI provider
 * section shows (synced cache wins, otherwise the registry's known models).
 */
async function loadModelOptions(): Promise<{ options: AiModelInfo[]; platformModel: string }> {
  const rows = await db.setting.findMany({
    where: { key: { in: ["aiProvider", "aiModelsCache", "aiModel"] } },
    select: { key: true, value: true },
  });
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const preset = resolveAiProvider(map.aiProvider);
  const cache = cacheForProvider(parseAiModelsCache(map.aiModelsCache), preset.id);
  const options = cache.models.length > 0 ? cache.models : preset.knownModels;
  const platformModel = (map.aiModel ?? "").trim() || preset.knownModels[0]?.id || "glm-4.6";
  return { options, platformModel };
}

export default async function AdminAiAgentsPage() {
  const [agents, { options, platformModel }] = await Promise.all([
    db.aiAgent.findMany({ orderBy: { createdAt: "asc" } }),
    loadModelOptions(),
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

  return <AgentsManager initialItems={items} modelOptions={options} platformModel={platformModel} />;
}
