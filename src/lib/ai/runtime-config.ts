/**
 * [INPUT]: depends on Prisma Setting rows, provider registry/config, gateway registry, gateway-route service and provider adapters types
 * [OUTPUT]: exports runtime mode, runtimeReady, readAiConfig, async gateway routing, setup-problem text and setting reader; re-exports neutral runtime contracts
 * [POS]: configuration/routing layer of src/lib/ai/runtime; keeps runtime execution file within file-size limits
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import {
  AI_SETTINGS_LOCATION,
  resolveAiFlavor,
  type AiFlavor,
} from "@/lib/ai/providers";
import type { AiRuntimeConfig, AiRuntimeMode } from "@/lib/ai/contracts";
import { resolveProviderRuntime } from "@/lib/ai/provider-config";
import { isCatalogModelAllowed } from "@/lib/ai/model-catalog";
import { getGatewayProviderPath } from "@/lib/services/ai-gateway-routes";
import { decideCompletionEgress } from "@/lib/ai/egress";
import {
  activeGatewayId,
  gatewaySetupProblem,
  isGatewayConfigured,
  resolveGatewayRoute,
} from "@/lib/ai/gateway";

export type { AiRuntimeConfig, AiRuntimeMode } from "@/lib/ai/contracts";

/** Production always uses AI Gateway. Direct provider calls are dev/test only. */
export function aiRuntimeMode(): AiRuntimeMode {
  if (process.env.NODE_ENV === "production") return "gateway";
  const mode = (process.env.AI_RUNTIME_MODE ?? "").trim().toLowerCase();
  return mode === "gateway" || mode === "dev-direct" ? mode : "dev-direct";
}

export function isGatewayRuntime(): boolean {
  return aiRuntimeMode() === "gateway";
}

/**
 * Single readiness rule for reads and model overrides. In Gateway mode a
 * missing configured Gateway always blocks the call, even when an explicit
 * model override satisfies the provider's "Model" requirement.
 */
export function runtimeReady(
  config: Pick<AiRuntimeConfig, "missing" | "flavor"> & { gatewayId?: string },
  mode: AiRuntimeMode = aiRuntimeMode(),
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (config.missing.length > 0) return false;
  if (mode !== "gateway") return true;
  if (config.flavor === "cloudflare-workers-ai") return true;
  return isGatewayConfigured({ gatewayId: config.gatewayId, env });
}

/**
 * The runtime configuration of the selected provider, or of `providerId` (an assistant may use a
 * model of any provider with a saved key: that provider's own key, base URL and model cache).
 */
export async function readAiConfig(providerId?: string): Promise<AiRuntimeConfig> {
  const runtime = await resolveProviderRuntime(providerId);
  const preset = runtime.preset;
  const flavor: AiFlavor = resolveAiFlavor(preset, await getSetting("aiCustomFlavor"));
  const model = runtime.selectedModel;

  const missing: string[] = [];
  if (!runtime.providerSelected) {
    // Nothing (or an unsupported legacy value) is saved — the other checks
    // would describe the placeholder preset, not a real choice.
    missing.push("Provider");
  } else {
    if (runtime.entry.credentialError) missing.push("API key");
    if (preset.requiresApiKey && !runtime.apiKey) missing.push("API key");
    if (preset.requiresBaseUrl && !runtime.baseUrl) missing.push("Base URL");
    if (!model) missing.push("Model");
    else if (!runtime.selectedModelAvailable) missing.push("Model");
  }

  const gatewayId = activeGatewayId();
  const runtimeMode = aiRuntimeMode();
  const egress = decideCompletionEgress({ providerId: preset.id, runtimeMode, gatewayId });
  return {
    preset,
    flavor,
    apiKey: runtime.apiKey,
    baseUrl: runtime.baseUrl,
    model,
    network: (await getSetting("aiNetworkAccess")) === "true" && preset.capabilities.network,
    modelsCache: runtime.modelsCache,
    ready: runtimeReady({ missing, flavor, gatewayId }, runtimeMode),
    missing,
    runtimeMode,
    gatewayId,
    egressMode: egress.mode,
    egressReason: egress.reason,
    routeCategory: egress.routeCategory,
  };
}

/** Resolve the effective request route: active gateway adapter or explicit direct/native policy. */
export async function withGatewayRoute(config: AiRuntimeConfig): Promise<AiRuntimeConfig> {
  if (!isGatewayRuntime()) return config;
  const gatewayId = config.gatewayId ?? activeGatewayId();
  const egress = decideCompletionEgress({
    providerId: config.preset.id,
    runtimeMode: config.runtimeMode ?? aiRuntimeMode(),
    gatewayId,
  });
  if (egress.mode !== "gateway") {
    return {
      ...config,
      gatewayId: undefined,
      egressMode: "direct",
      egressReason: egress.reason,
      routeCategory: egress.routeCategory,
    };
  }
  const providerPath = await getGatewayProviderPath(gatewayId, config.preset.id);
  const route = resolveGatewayRoute({
    providerId: config.preset.id,
    flavor: config.flavor,
    chatPath: config.preset.chatPath,
    providerPath,
    gatewayId,
  });
  if (!route) return config;
  return {
    ...config,
    baseUrl: route.baseUrl,
    chatPath: route.chatPath,
    headers: route.headers,
    gatewayId: route.gatewayId,
    egressMode: "gateway",
    egressReason: egress.reason,
    routeCategory: "gateway",
  };
}

export type AiReadiness =
  | { ok: true; config: AiRuntimeConfig }
  | { ok: false; code: "config" | "model"; message: string; config: AiRuntimeConfig };

/**
 * The single AI readiness gate reused by chat preflight, copilots, workflows, summaries and
 * runAiCompletion. It applies the same provider/model override rules before any provider call,
 * message write, quota reservation or usage-ledger row.
 */
export async function checkAiReadiness(providerId?: string, modelOverride?: string): Promise<AiReadiness> {
  const config = await readAiConfig(providerId);
  const model = (modelOverride ?? "").trim();
  if (model) {
    config.model = model;
    config.missing = config.missing.filter((m) => m !== "Model");
  }
  config.ready = runtimeReady(config, config.runtimeMode);
  if (!config.ready) return { ok: false, code: "config", message: describeAiSetupProblem(config), config };
  if (model && !(await isCatalogModelAllowed(config.preset.id, model))) {
    return { ok: false, code: "model", message: `The model "${model}" is disabled or unavailable. An admin can enable it in Admin → AI → Models or pick another model.`, config };
  }
  return { ok: true, config };
}

/** Read one Setting row (empty string when absent). */
export async function getSetting(key: string): Promise<string> {
  const row = await db.setting.findUnique({ where: { key }, select: { value: true } });
  return row?.value ?? "";
}

/**
 * Human-readable setup error. Shown to admins (copilot runs, test connection)
 * and to chat users, so it names WHAT is missing and WHERE to fix it.
 */
export function describeAiSetupProblem(cfg: Pick<AiRuntimeConfig, "missing" | "preset" | "runtimeMode" | "flavor"> & { gatewayId?: string }): string {
  if (cfg.missing.includes("Provider")) {
    return `The AI assistant is not set up yet — no AI provider has been chosen. An admin can choose one in ${AI_SETTINGS_LOCATION}.`;
  }
  const egress = decideCompletionEgress({ providerId: cfg.preset.id, runtimeMode: cfg.runtimeMode, gatewayId: cfg.gatewayId });
  if (egress.mode === "gateway" && !isGatewayConfigured({ gatewayId: cfg.gatewayId })) {
    const problem = gatewaySetupProblem({ gatewayId: cfg.gatewayId });
    return `The AI assistant is not set up yet — ${problem ?? "AI Gateway is not configured."}`;
  }
  return `The AI provider (${cfg.preset.vendor}) is not fully set up — missing: ${cfg.missing.join(", ")}. An admin can complete it in ${AI_SETTINGS_LOCATION}.`;
}
