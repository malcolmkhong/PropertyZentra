/**
 * [INPUT]: depends on workflow/copilot/source/custom-provider services, provider config store and settings validation
 * [OUTPUT]: exports automation and AI-provider tool executors, including custom-provider aware ai_provider_update
 * [POS]: AI tool adapter layer; routes provider changes to the same services as admin screens
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * AI & automation configuration tools — workflows, copilots, research sources and the AI provider.
 *
 * AI & automation configuration tools — workflows, copilots, research sources and the AI provider.
 *  * Writes go through the same services as the admin routes (src/lib/services/workflows.ts,
 *  * copilots.ts, sources.ts, ai-models.ts); this file only translates names to ids and
 *  * everyday arguments to the services' body shape.
 */
import { db } from "@/lib/core/db";
import { auditSettingValue, validateSettingValue } from "@/lib/settings/settings-validation";
import { applyProviderPatch, getEntry, loadProviderConfigFile, persistProviderConfigFile, type ProviderConfigFile, type ProviderPatchUpdate } from "@/lib/ai/provider-config";
import { AI_PROVIDER_IDS, getAiProvider, isAiProviderId, isCustomProviderId } from "@/lib/ai/providers";
import { customProviderPreset, getCustomProviderRecordByProviderId } from "@/lib/ai/providers/custom";
import { updateCustomProvider } from "@/lib/services/custom-providers";
import { createWorkflow, updateWorkflow, type WorkflowStep } from "@/lib/services/workflows";
import { updateCopilot } from "@/lib/services/copilots";
import { createSource, updateSource } from "@/lib/services/sources";
import { ModelRefreshError, refreshAiModels } from "@/lib/services/ai-models";
import type { ServiceActor } from "@/lib/services/service-utils";
import { toStringList } from "@/lib/services/service-utils";
import { argText, argFlag, has, pickOne, rejectUnknownArgs, auditAi, preflightPassed, whenText } from "./shared";
import type { ToolArgs, ToolContext, ExecutorMap } from "./types";

function requireAdmin(ctx: ToolContext): void {
  if (ctx.role !== "ADMIN") throw new Error("Admin access required");
}

const actorOf = (ctx: ToolContext): ServiceActor => ({ id: ctx.userId, name: ctx.userName, via: "ai_chat" });

/** Copilot by key or display name — an exact key / name wins, a partial match must be unique. */
export async function resolveCopilot(ref: string) {
  const direct = await db.aiAgent.findUnique({ where: { key: ref } });
  if (direct) return direct;
  const needle = ref.toLowerCase();
  const all = await db.aiAgent.findMany({ orderBy: { key: "asc" } });
  const exact = all.filter((a) => a.key.toLowerCase() === needle || a.name.toLowerCase() === needle);
  if (exact.length === 1) return exact[0];
  const partial = all.filter((a) => a.key.toLowerCase().includes(needle) || a.name.toLowerCase().includes(needle));
  if (partial.length === 0) throw new Error(`Copilot "${ref}" not found — copilots: ${all.map((a) => `${a.name} (${a.key})`).join(", ")}`);
  return pickOne(ref, partial, (a) => a.name, (a) => a.key, "Copilot");
}

/** Workflow by id or name — an exact name wins, a partial match must be unique. */
export async function resolveWorkflow(ref: string) {
  const direct = await db.workflow.findUnique({ where: { id: ref } });
  if (direct) return direct;
  const needle = ref.toLowerCase();
  const all = await db.workflow.findMany({ orderBy: { createdAt: "asc" } });
  const exact = all.filter((w) => w.name.toLowerCase() === needle);
  if (exact.length === 1) return exact[0];
  return pickOne(ref, all.filter((w) => w.name.toLowerCase().includes(needle)), (w) => w.name, (w) => w.id, "Workflow");
}

/** Steps from the model: copilot keys / names (list or comma string) or {agentKey|key|copilot, params} objects. */
async function stepsArg(raw: unknown): Promise<WorkflowStep[]> {
  const items: unknown[] = typeof raw === "string" ? toStringList(raw) : Array.isArray(raw) ? raw : [raw];
  const steps: WorkflowStep[] = [];
  for (const item of items) {
    const stepFields = item && typeof item === "object" ? (item as Record<string, unknown>) : null;
    const ref = String(stepFields ? stepFields.agentKey ?? stepFields.key ?? stepFields.copilot ?? "" : item ?? "").trim();
    if (!ref) throw new Error("Every step needs a copilot key or name");
    const copilot = await resolveCopilot(ref);
    steps.push({ agentKey: copilot.key, params: (stepFields?.params ?? {}) as Record<string, unknown> });
  }
  return steps;
}

/** Source names with the stored spelling (case-insensitive exact match); unknown names pass through for the service to reject. */
async function sourceNamesArg(raw: unknown): Promise<string[]> {
  const names = toStringList(raw);
  if (names.length === 0) return names;
  const all = await db.researchSource.findMany({ select: { name: true } });
  return names.map((n) => all.find((s) => s.name.toLowerCase() === n.toLowerCase())?.name ?? n);
}

const WORKFLOW_ARGS = ["id", "name", "description", "trigger", "intervalMinutes", "status", "requireApproval", "timeoutMinutes", "maxRetries", "steps", "sourceNames"] as const;
const COPILOT_ARGS = ["key", "instructions", "model", "costLimitUsd", "params", "maxItems", "topics", "topic"] as const;
const SOURCE_ARGS = ["name", "newName", "url", "feedUrl", "type", "method", "accessLevel", "status", "notes", "reliability"] as const;

/** Copilot run params: params (object / JSON) or the shortcuts maxItems / topics / topic; null clears. */
function copilotParamsArg(args: ToolArgs): unknown {
  if (has(args, "params")) return args.params;
  if (has(args, "maxItems")) return { maxItems: args.maxItems };
  if (has(args, "topics")) return args.topics === null || args.topics === "" ? null : { topics: toStringList(args.topics) };
  if (has(args, "topic")) return args.topic === null || args.topic === "" ? null : { topic: args.topic };
  return undefined;
}

function scheduleText(w: { trigger: string; intervalMinutes: number | null; nextRunAt: Date | null }): string {
  return w.trigger === "SCHEDULE" ? `every ${w.intervalMinutes} min, next run ${w.nextRunAt ? whenText(w.nextRunAt) : "pending"}` : "manual";
}

function workflowSummary(w: { name: string; id: string; status: string; trigger: string; intervalMinutes: number | null; nextRunAt: Date | null; requireApproval: boolean; timeoutMinutes: number; maxRetries: number; steps: string; sourceNames: string | null }): string {
  const steps = (JSON.parse(w.steps) as WorkflowStep[]).map((s) => s.agentKey).join(" -> ");
  const sources = JSON.parse(w.sourceNames ?? "[]") as string[];
  return `"${w.name}" (id ${w.id}): ${w.status}, ${scheduleText(w)}, steps ${steps}, sources ${sources.join(", ") || "none"}, approval ${w.requireApproval ? "required" : "not required"}, timeout ${w.timeoutMinutes} min, ${w.maxRetries} retr${w.maxRetries === 1 ? "y" : "ies"}`;
}

export const automationConfigExecutors: ExecutorMap = {
  async workflow_config_update(args, ctx) {
    requireAdmin(ctx);
    rejectUnknownArgs(args, WORKFLOW_ARGS);
    const body: Record<string, unknown> = {};
    for (const k of ["name", "description", "trigger", "intervalMinutes", "status", "requireApproval", "timeoutMinutes", "maxRetries"] as const) {
      if (has(args, k)) body[k] = args[k];
    }
    if (has(args, "steps")) body.steps = await stepsArg(args.steps);
    if (has(args, "sourceNames")) body.sourceNames = await sourceNamesArg(args.sourceNames);
    const ref = argText(args, "id");
    if (!ref) {
      const name = argText(args, "name");
      const clash = name ? await db.workflow.findFirst({ where: { name } }) : null;
      if (clash) throw new Error(`A workflow named "${clash.name}" already exists (id ${clash.id}) — pass id to update it, or choose another name to create a new one`);
      if (!has(args, "steps")) throw new Error("To create a workflow pass name and steps (copilot keys in run order) — or pass id (workflow id or name) to update one");
      if (ctx.dryRun) return preflightPassed({ target: { label: `New workflow "${name ?? ""}"`, href: "/admin/workflows" } });
      const created = await createWorkflow(body, actorOf(ctx));
      return { summary: `Workflow created: ${workflowSummary(created)}.`, link: "/admin/workflows" };
    }
    const workflow = await resolveWorkflow(ref);
    if (ctx.dryRun) return preflightPassed({ target: { label: `Workflow ${workflow.name}`, href: "/admin/workflows" }, before: workflow });
    const { item, fields } = await updateWorkflow(workflow.id, body, actorOf(ctx));
    return { summary: `Workflow updated (${fields.join(", ")}): ${workflowSummary(item)}.`, link: "/admin/workflows" };
  },

  async copilot_config_update(args, ctx) {
    requireAdmin(ctx);
    rejectUnknownArgs(args, COPILOT_ARGS);
    const key = argText(args, "key");
    if (!key) throw new Error("copilot key is required");
    const agent = await resolveCopilot(key);
    const body: Record<string, unknown> = {};
    if (has(args, "instructions")) body.instructions = args.instructions;
    if (has(args, "model")) {
      // "default" / "platform" → "" = follow the platform model from Settings → AI provider
      const model = String(args.model ?? "").trim();
      body.model = ["default", "platform", "platform default"].includes(model.toLowerCase()) ? "" : model;
    }
    if (has(args, "costLimitUsd")) body.costLimitUsd = args.costLimitUsd;
    const params = copilotParamsArg(args);
    if (params !== undefined) body.params = params;
    if (Object.keys(body).length === 0) throw new Error("Nothing to update — pass instructions, model, costLimitUsd or params");
    if (ctx.dryRun) return preflightPassed({ target: { label: `Copilot ${agent.name}`, href: "/admin/copilots" }, before: agent });
    const { item, fields } = await updateCopilot(agent.key, body, actorOf(ctx));
    const parts = [
      fields.includes("model") ? `model ${item.model || "platform default"}` : null,
      fields.includes("cost limit") ? `cost limit US$${item.costLimitUsd}` : null,
      fields.includes("run params") ? `run params ${item.params ?? "defaults"}` : null,
      fields.includes("instructions") ? (item.instructions ? "instructions replaced" : "instructions cleared") : null,
    ].filter(Boolean);
    return { summary: `Copilot "${agent.name}" configuration updated: ${parts.join("; ")}.`, link: "/admin/copilots" };
  },

  async automation_toggle(args, ctx) {
    requireAdmin(ctx);
    rejectUnknownArgs(args, ["type", "key", "id", "name", "paused"]);
    const kind = argText(args, "type")?.toLowerCase();
    const paused = argFlag(args, "paused");
    if (paused === undefined) throw new Error("paused must be true (pause) or false (resume)");
    const ref = argText(args, "key") ?? argText(args, "id") ?? argText(args, "name");
    if (kind === "copilot") {
      if (!ref) throw new Error("copilot key or name is required");
      const agent = await resolveCopilot(ref);
      if (ctx.dryRun) return preflightPassed({ target: { label: `Copilot ${agent.name}`, href: "/admin/copilots" }, before: { status: agent.status } });
      await updateCopilot(agent.key, { status: paused ? "PAUSED" : "IDLE" }, actorOf(ctx));
      return { summary: `Copilot "${agent.name}" ${paused ? "paused" : "resumed"}.`, link: "/admin/copilots" };
    }
    if (kind === "workflow") {
      if (!ref) throw new Error("workflow id or name is required");
      const workflow = await resolveWorkflow(ref);
      if (ctx.dryRun) return preflightPassed({ target: { label: `Workflow ${workflow.name}`, href: "/admin/workflows" }, before: { status: workflow.status } });
      await updateWorkflow(workflow.id, { status: paused ? "PAUSED" : "ACTIVE" }, actorOf(ctx));
      return { summary: `Workflow "${workflow.name}" ${paused ? "paused" : "activated"}.`, link: "/admin/workflows" };
    }
    throw new Error('type must be "copilot" or "workflow"');
  },

  async source_write(args, ctx) {
    requireAdmin(ctx);
    rejectUnknownArgs(args, SOURCE_ARGS);
    const name = argText(args, "name");
    if (!name) throw new Error("name is required (an existing source name to update it, a new one to create it)");
    const body: Record<string, unknown> = {};
    for (const k of ["url", "feedUrl", "type", "method", "accessLevel", "status", "notes", "reliability"] as const) {
      if (has(args, k)) body[k] = args[k];
    }
    const all = await db.researchSource.findMany({ select: { name: true } });
    const existing = all.find((s) => s.name === name) ?? all.find((s) => s.name.toLowerCase() === name.toLowerCase());
    if (!existing) {
      if (has(args, "newName")) throw new Error(`newName only renames an existing source — "${name}" is not registered`);
      if (!argText(args, "url")) throw new Error(`"${name}" is a new source — url (https://…) is required to create it`);
      if (ctx.dryRun) return preflightPassed({ target: { label: `New research source "${name}"`, href: "/admin/sources" } });
      const source = await createSource({ ...body, name }, actorOf(ctx));
      return { summary: `Research source "${source.name}" created: ${source.type}/${source.method}, ${source.accessLevel}, ${source.status}, reliability ${source.reliability}%, ${source.url}.`, link: "/admin/sources" };
    }
    if (has(args, "newName")) body.name = args.newName;
    if (ctx.dryRun) return preflightPassed({ target: { label: `Research source ${existing.name}`, href: "/admin/sources" } });
    const { item, fields, renamedFrom } = await updateSource(existing.name, body, actorOf(ctx));
    return {
      summary: `Research source "${item.name}" updated (${fields.join(", ")})${renamedFrom ? ` — renamed from "${renamedFrom}"` : ""}: ${item.type}/${item.method}, ${item.accessLevel}, ${item.status}, reliability ${item.reliability}%.`,
      link: "/admin/sources",
    };
  },

  async ai_models_fetch(args, ctx) {
    requireAdmin(ctx);
    rejectUnknownArgs(args, ["provider"]);
    if (ctx.dryRun) return preflightPassed({ target: { label: "AI model list", href: "/admin/settings" } });
    try {
      const refresh = await refreshAiModels(argText(args, "provider"), actorOf(ctx));
      const ids = refresh.models.map((m) => m.id);
      const shown = ids.slice(0, 80);
      return {
        summary: `Fetched ${refresh.count} model(s) from ${refresh.providerLabel} (${refresh.providerId}); current model: ${refresh.selectedModel || "none selected"}. Models: ${shown.join(", ")}${ids.length > shown.length ? ` … and ${ids.length - shown.length} more` : ""}.`,
        data: { providerId: refresh.providerId, selectedModel: refresh.selectedModel, syncedAt: refresh.syncedAt, models: ids },
        link: "/admin/settings",
      };
    } catch (e) {
      if (e instanceof ModelRefreshError) throw new Error(`Could not fetch the model list (${e.kind}): ${e.message}`);
      throw e;
    }
  },

  async ai_provider_update(args, ctx) {
    requireAdmin(ctx);
    const provider = argText(args, "provider");
    const rawStr = (key: string) => (typeof args[key] === "string" ? (args[key] as string).trim() : undefined); // keeps "" (explicit clear)
    const model = rawStr("model");
    const baseUrl = rawStr("baseUrl");
    const apiKey = rawStr("apiKey");
    const networkAccess = argFlag(args, "networkAccess");
    if (args.networkAccess !== undefined && networkAccess === undefined) throw new Error("networkAccess must be true or false");
    const customFlavor = argText(args, "customFlavor");
    if ([provider, model, baseUrl, apiKey, networkAccess, customFlavor].every((v) => v === undefined)) {
      throw new Error("Nothing to update — pass provider, model, baseUrl, apiKey, networkAccess or customFlavor");
    }

    // 1. global keys — validated by the shared settings validators (same as the settings route)
    const globals: { key: string; value: string }[] = [];
    if (provider !== undefined) globals.push({ key: "aiProvider", value: provider });
    if (networkAccess !== undefined) globals.push({ key: "aiNetworkAccess", value: String(networkAccess) });
    if (customFlavor !== undefined) globals.push({ key: "aiCustomFlavor", value: customFlavor });
    for (const g of globals) {
      const violation = validateSettingValue(g.key, g.value);
      if (violation) throw new Error(violation);
    }

    // 2. per-provider entry — validated BEFORE anything is written (same rules as the provider-config route)
    const touchesEntry = model !== undefined || baseUrl !== undefined || apiKey !== undefined;
    const providerId = provider ?? (await db.setting.findUnique({ where: { key: "aiProvider" }, select: { value: true } }))?.value;
    let entryChange: { file: ProviderConfigFile; updates: ProviderPatchUpdate[]; modelKnown: boolean } | null = null;
    let customChange: { record: NonNullable<Awaited<ReturnType<typeof getCustomProviderRecordByProviderId>>> } | null = null;
    if (touchesEntry) {
      if (!isAiProviderId(providerId)) throw new Error(`No AI provider is selected — pass provider (one of: ${AI_PROVIDER_IDS.join(", ")}, or a custom_<providerKey> custom provider)`);
      if (isCustomProviderId(providerId)) {
        const record = await getCustomProviderRecordByProviderId(providerId);
        if (!record) throw new Error(`Custom provider "${providerId}" not found — create it in Admin → AI Providers first`);
        if (baseUrl !== undefined && !/^https:\/\/\S+$/i.test(baseUrl)) throw new Error("Custom providers require a https baseUrl");
        customChange = { record };
      } else {
        const { file } = await loadProviderConfigFile();
        const { entry } = getEntry(file, providerId);
        const updates = applyProviderPatch(entry, { baseUrl, apiKey, selectedModel: model });
        const models = entry.modelsCache.models;
        entryChange = { file, updates, modelKnown: model === undefined || model === "" || models.length === 0 || models.some((m) => m.id === model) };
      }
    }

    if (ctx.dryRun) return preflightPassed({ target: { label: "AI provider settings", href: customChange ? "/admin/ai/providers" : "/admin/settings" } });
    // 3. write: globals first (same order as the settings UI auto-save), then the provider entry
    for (const g of globals) {
      await db.setting.upsert({ where: { key: g.key }, update: { value: g.value }, create: { key: g.key, value: g.value, group: "general", label: g.key } });
    }
    if (globals.length > 0) {
      await auditAi(ctx, "settings_update", `Settings updated: ${globals.map((g) => g.key).join(", ")}`, {
        keys: globals.map((g) => g.key),
        values: Object.fromEntries(globals.map((g) => [g.key, auditSettingValue(g.key, g.value)])),
      });
    }
    const preset = customChange ? customProviderPreset(customChange.record) : getAiProvider(providerId);
    if (customChange) {
      await updateCustomProvider(
        customChange.record.id,
        {
          ...(baseUrl !== undefined ? { baseUrl } : {}),
          ...(apiKey !== undefined ? { apiKey } : {}),
          ...(model !== undefined ? { selectedModel: model } : {}),
        },
        actorOf(ctx),
      );
    } else if (entryChange) {
      await persistProviderConfigFile(entryChange.file);
      if (entryChange.updates.length > 0 && preset) {
        await auditAi(ctx, "ai_provider_config", `AI provider config updated for ${preset.vendor}: ${entryChange.updates.map((u) => u.field).join(", ")} by ${ctx.userName}`, {
          providerId,
          fields: entryChange.updates.map((u) => u.field),
          apiKeyMask: entryChange.updates.find((u) => u.field === "apiKey")?.masked ?? null, // never key material
        });
      }
    }

    // summary never contains key material (not even the masked preview)
    const updates: ProviderPatchUpdate[] = entryChange?.updates ?? (customChange
      ? [
          ...(model !== undefined ? [{ field: "selectedModel" as const }] : []),
          ...(baseUrl !== undefined ? [{ field: "baseUrl" as const }] : []),
          ...(apiKey !== undefined ? [{ field: "apiKey" as const }] : []),
        ]
      : []);
    const modelKnown = customChange ? true : entryChange?.modelKnown;
    const parts: string[] = [];
    if (provider !== undefined) parts.push(`provider → ${preset?.vendor ?? provider} (${provider})`);
    if (networkAccess !== undefined) parts.push(`network access ${networkAccess ? "on" : "off"}`);
    if (customFlavor !== undefined) parts.push(`custom protocol → ${customFlavor}${providerId !== "custom" ? " (only used by the custom provider)" : ""}`);
    for (const u of updates) {
      if (u.field === "selectedModel") parts.push(model ? `model → "${model}"${modelKnown ? "" : " (not in the fetched model list — verify it or fetch the model list again)"}` : "model cleared");
      if (u.field === "baseUrl") parts.push(baseUrl ? `base URL → ${baseUrl}` : "base URL reset to the preset default");
      if (u.field === "apiKey") parts.push(apiKey ? "API key replaced (stored server-side, unverified until models are fetched)" : "API key removed");
    }
    return {
      summary: parts.length ? `AI provider settings updated: ${parts.join("; ")}.` : "AI provider settings already had these values — nothing changed.",
      link: customChange ? "/admin/ai/providers" : "/admin/settings",
    };
  },
};
