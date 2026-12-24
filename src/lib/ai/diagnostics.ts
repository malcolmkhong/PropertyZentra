/**
 * [INPUT]: depends on runtime mode/gateway registry, provider runtime resolution, egress policy and URL safety
 * [OUTPUT]: exports AiConfigurationDiagnostic, AiConfigurationIssue and getAiConfigurationDiagnostic
 * [POS]: single server-side AI configuration diagnostic used by the admin diagnostics API; never returns secret values
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { activeGatewayId, gatewaySetupProblem, isGatewayConfigured } from "@/lib/ai/gateway";
import { decideCompletionEgress, type EgressDecision } from "@/lib/ai/egress";
import { resolveProviderRuntime } from "@/lib/ai/provider-config";
import { getSelectedProviderId } from "@/lib/ai/platform-selection";
import { validatePublicHttpsUrlWithDns } from "@/lib/ai/url-safety";
import { aiRuntimeMode } from "@/lib/ai/runtime-config";

export type AiConfigurationIssue = {
  code: string;
  severity: "error" | "warning";
  area: "gateway" | "provider" | "credential" | "model" | "url";
  message: string;
};

export type AiConfigurationDiagnostic = {
  ok: boolean;
  runtimeMode: "auto" | "gateway" | "dev-direct";
  gatewayId: string;
  providerId: string | null;
  providerLabel: string | null;
  model: string | null;
  egress: EgressDecision | null;
  issues: AiConfigurationIssue[];
  generatedAt: string;
};

export async function getAiConfigurationDiagnostic(): Promise<AiConfigurationDiagnostic> {
  const runtimeMode = aiRuntimeMode();
  const gatewayId = activeGatewayId();
  const issues: AiConfigurationIssue[] = [];
  let providerId: string | null = null;
  let providerLabel: string | null = null;
  let model: string | null = null;
  let egress: EgressDecision | null = null;

  try {
    const selected = await getSelectedProviderId();
    if (!selected) {
      issues.push({
        code: "provider_not_selected",
        severity: "error",
        area: "provider",
        message: "No AI provider is selected. Choose one in Admin → Settings → AI provider.",
      });
    } else {
      providerId = selected;
      egress = decideCompletionEgress({ providerId: selected, runtimeMode, gatewayId });
      if (egress.mode === "gateway" && !isGatewayConfigured({ gatewayId })) {
        issues.push({
          code: "gateway_not_configured",
          severity: "error",
          area: "gateway",
          message: gatewaySetupProblem({ gatewayId }) ?? "AI Gateway is not configured.",
        });
      }
      const runtime = await resolveProviderRuntime();
      providerLabel = runtime.preset.vendor;
      model = runtime.selectedModel || null;
      if (!runtime.providerSelected) {
        issues.push({
          code: "provider_unavailable",
          severity: "error",
          area: "provider",
          message: `The selected provider "${selected}" is disabled or no longer available.`,
        });
      }
      if (runtime.entry.credentialError) {
        issues.push({
          code: "credential_unreadable",
          severity: "error",
          area: "credential",
          message: runtime.entry.credentialError,
        });
      } else if (runtime.preset.requiresApiKey && !runtime.apiKey) {
        issues.push({
          code: "missing_api_key",
          severity: "error",
          area: "credential",
          message: `The ${runtime.preset.vendor} API key is missing. Add it in Admin → Settings → AI provider.`,
        });
      }
      if (runtime.preset.requiresBaseUrl && !runtime.baseUrl) {
        issues.push({
          code: "missing_base_url",
          severity: "error",
          area: "url",
          message: `The ${runtime.preset.vendor} base URL is missing. Add it in Admin → Settings → AI provider.`,
        });
      } else if (runtime.baseUrl) {
        try {
          await validatePublicHttpsUrlWithDns(runtime.baseUrl, "Base URL");
        } catch (e) {
          issues.push({
            code: "invalid_provider_url",
            severity: "error",
            area: "url",
            message: e instanceof Error ? e.message : "Provider base URL is invalid.",
          });
        }
      }
      if (!runtime.selectedModel) {
        issues.push({
          code: "missing_model",
          severity: "error",
          area: "model",
          message: `No model is selected for ${runtime.preset.vendor}. Choose one in Admin → Settings → AI provider.`,
        });
      } else if (!runtime.selectedModelAvailable) {
        issues.push({
          code: "model_unavailable",
          severity: "error",
          area: "model",
          message: `The selected model "${runtime.selectedModel}" is disabled or unavailable in Admin → AI → Models.`,
        });
      }
    }
    if (egress?.mode === "gateway" && !isGatewayConfigured({ gatewayId }) && !issues.some((issue) => issue.code === "gateway_not_configured")) {
      issues.push({
        code: "gateway_not_configured",
        severity: "error",
        area: "gateway",
        message: gatewaySetupProblem({ gatewayId }) ?? "AI Gateway is not configured.",
      });
    }
  } catch (e) {
    issues.push({
      code: "diagnostic_error",
      severity: "error",
      area: "provider",
      message: e instanceof Error ? e.message.slice(0, 300) : "Failed to inspect AI configuration.",
    });
  }

  return {
    ok: issues.every((issue) => issue.severity !== "error"),
    runtimeMode,
    gatewayId,
    providerId,
    providerLabel,
    model,
    egress,
    issues,
    generatedAt: new Date().toISOString(),
  };
}
