/**
 * [INPUT]: depends on AiModelInfo type
 * [OUTPUT]: exports ProviderState, CustomProviderState, GlobalState, status maps and model hint helpers
 * [POS]: shared types/helpers for the AI provider settings section
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { AiModelInfo } from "@/lib/ai/providers";

export type ConnectionStatus = "not_connected" | "connected" | "invalid_key" | "error";

export type ProviderState = {
  hasApiKey: boolean;
  apiKeyMasked: string;
  baseUrl: string;
  selectedModel: string;
  modelsCache: { syncedAt: string | null; source: "api" | "static" | null; models: AiModelInfo[] };
  connection: { status: ConnectionStatus; checkedAt: string | null; message: string | null };
};

export type GlobalState = { aiProvider: string; aiNetworkAccess: string; aiCustomFlavor: string };

export type CustomProviderState = {
  id: string;
  providerId: string;
  providerKey: string;
  displayName: string;
  apiType: "openai_compatible" | "anthropic_compatible";
  discoveryEndpoint: string | null;
  pricingEndpoint: string | null;
  isEnabled: boolean;
  hasApiKey: boolean;
  apiKeyMasked: string;
  syncStatus: string;
  lastSyncAt: string | null;
  lastSyncError: string | null;
} & ProviderState;

export type FetchErrorKind = "auth" | "permission" | "rate_limit" | "network" | "server" | "request" | "config" | "empty";

/** Auto-save status shown in the footer bar. */
export type SaveState = { status: "idle" | "saving" | "saved" | "failed"; error?: string };

/** One queued auto-save change (global setting or per-provider field). */
export type SaveItem = { kind: "global" | "provider"; field: string; value: string; providerId?: string };

export function emptyProvider(): ProviderState {
  return {
    hasApiKey: false,
    apiKeyMasked: "",
    baseUrl: "",
    selectedModel: "",
    modelsCache: { syncedAt: null, source: null, models: [] },
    connection: { status: "not_connected", checkedAt: null, message: null },
  };
}

export const CONNECTION_META: Record<ConnectionStatus, { label: string; cls: string; dot: string }> = {
  connected: { label: "Connected", cls: "border-emerald-200 bg-emerald-50 text-emerald-800", dot: "bg-emerald-500" },
  invalid_key: { label: "Invalid API key", cls: "border-destructive/40 bg-destructive/5 text-destructive", dot: "bg-destructive" },
  error: { label: "Error", cls: "border-amber-300 bg-amber-50 text-amber-800", dot: "bg-amber-500" },
  not_connected: { label: "Not connected", cls: "border-border bg-muted/40 text-muted-foreground", dot: "bg-muted-foreground/40" },
};

export const FETCH_ERROR_LABEL: Record<FetchErrorKind, string> = {
  auth: "Invalid API key",
  permission: "Permission denied",
  rate_limit: "Rate limited",
  network: "Network error",
  server: "Provider outage",
  request: "Request rejected",
  config: "Configuration incomplete",
  empty: "Empty model list",
};

export type UsagePayload = {
  totals: { requests: number; success: number; errors: number; cancelled?: number; promptTokens: number; completionTokens: number; costUsd: number; pricedRequests: number; creditsSen?: number };
  recent: {
    id: string; providerLabel: string; model: string; operation: string; status: string;
    totalTokens: number | null; tokensEstimated: boolean; costUsd: number | null; pricingKnown: boolean;
    durationMs: number | null; errorMessage: string | null; createdAt: string;
    /** credits charged to the user for this completion (chat replies only; null when not charged) */
    creditsSen?: number | null;
    gatewayId?: string | null;
    egressMode?: string | null;
    routeCategory?: string | null;
    upstreamRequestId?: string | null;
    errorCategory?: string | null;
  }[];
};

export type TestResult =
  | { ok: true; providerLabel: string; model: string; text: string; latencyMs: number; promptTokens: number; completionTokens: number; tokensEstimated: boolean; costUsd: number | null; pricingKnown: boolean }
  | { ok: false; providerLabel: string; error: string; errorCategory?: string };

export function modelHint(model: AiModelInfo): string | undefined {
  if (typeof model.promptPrice === "number" && typeof model.completionPrice === "number") {
    return `$${model.promptPrice}/M in · $${model.completionPrice}/M out`;
  }
  return undefined;
}
