/**
 * [INPUT]: depends on Prisma Setting rows, provider registry/config, gateway registry and provider adapters types
 * [OUTPUT]: exports runtime mode, AiRuntimeConfig, runtimeReady, readAiConfig, gateway routing, setup-problem text and setting reader
 * [POS]: configuration/routing layer of src/lib/ai/runtime; keeps runtime execution file within file-size limits
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import {
  AI_SETTINGS_LOCATION,
  resolveAiFlavor,
  type AiFlavor,
  type AiModelsCache,
  type AiProviderPreset,
} from "@/lib/ai/providers";
import { resolveProviderRuntime } from "@/lib/ai/provider-config";
import {
  activeGatewayId,
  isGatewayConfigured,
  resolveGatewayAdapter,
  resolveGatewayRoute,
} from "@/lib/ai/gateway";

export type AiRuntimeMode = "auto" | "gateway" | "dev-direct";

/** Production always uses AI Gateway. Direct provider calls are dev/test only. */
export function aiRuntimeMode(): AiRuntimeMode {
  if (process.env.NODE_ENV === "production") return "gateway";
  const mode = (process.env.AI_RUNTIME_MODE ?? "").trim().toLowerCase();
  return mode === "gateway" || mode === "dev-direct" ? mode : "dev-direct";
}

export function isGatewayRuntime(): boolean {
  return aiRuntimeMode() === "gateway";
}

export type AiRuntimeConfig = {
  preset: AiProviderPreset;
  flavor: AiFlavor;
  apiKey: string;
  baseUrl: string | null;
  model: string;
  network: boolean;
  modelsCache: AiModelsCache;
  ready: boolean;
  missing: string[];
  runtimeMode: AiRuntimeMode;
  /** resolved gateway id when running through a gateway */
  gatewayId?: string;
  /** effective chat path (gateway or provider) */
  chatPath?: string;
  /** gateway/protocol headers merged by the adapter */
  headers?: Record<string, string>;
};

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
    if (preset.requiresApiKey && !runtime.apiKey) missing.push("API key");
    if (preset.requiresBaseUrl && !runtime.baseUrl) missing.push("Base URL");
    if (!model) missing.push("Model");
  }

  const gatewayId = activeGatewayId();
  const runtimeMode = aiRuntimeMode();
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
  };
}

/** Resolve the effective request route: direct provider or the active gateway adapter. */
export function withGatewayRoute(config: AiRuntimeConfig): AiRuntimeConfig {
  if (!isGatewayRuntime()) return config;
  const route = resolveGatewayRoute({
    providerId: config.preset.id,
    flavor: config.flavor,
    chatPath: config.preset.chatPath,
    gatewayProviderPath: config.preset.gatewayProviderPath,
    gatewayId: config.gatewayId,
  });
  if (!route) return config;
  return { ...config, baseUrl: route.baseUrl, chatPath: route.chatPath, headers: route.headers, gatewayId: route.gatewayId };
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
  if (cfg.runtimeMode === "gateway" && !isGatewayConfigured({ gatewayId: cfg.gatewayId })) {
    const adapter = resolveGatewayAdapter(cfg.gatewayId);
    if (adapter?.id === "cloudflare") {
      return "The AI assistant is not set up yet — Cloudflare AI Gateway is not configured. Set CLOUDFLARE_AI_GATEWAY_BASE_URL on the server.";
    }
    return `The AI assistant is not set up yet — ${adapter?.label ?? "AI Gateway"} is not configured.`;
  }
  return `The AI provider (${cfg.preset.vendor}) is not fully set up — missing: ${cfg.missing.join(", ")}. An admin can complete it in ${AI_SETTINGS_LOCATION}.`;
}
