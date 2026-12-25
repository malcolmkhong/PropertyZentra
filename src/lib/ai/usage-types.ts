/**
 * [INPUT]: no runtime dependencies; client-safe AI usage payload contract
 * [OUTPUT]: exports UsagePayload and UsageModelPayload for the usage API, Settings ledger and model dashboard
 * [POS]: shared type boundary under src/lib/ai; both admin UI surfaces read the same shape without importing route components
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

export type UsageModelPayload = {
  providerId: string;
  providerLabel: string;
  model: string;
  requests: number;
  errors: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd: number;
};

export type UsagePayload = {
  totals: {
    requests: number;
    success: number;
    errors: number;
    cancelled?: number;
    promptTokens: number;
    completionTokens: number;
    costUsd: number;
    pricedRequests: number;
    creditsSen?: number;
  };
  byProvider?: {
    providerId: string;
    providerLabel: string;
    requests: number;
    totalTokens: number;
    costUsd: number;
    errors: number;
  }[];
  byModel?: UsageModelPayload[];
  recent: {
    id: string;
    providerLabel: string;
    model: string;
    operation: string;
    status: string;
    totalTokens: number | null;
    tokensEstimated: boolean;
    costUsd: number | null;
    pricingKnown: boolean;
    durationMs: number | null;
    errorMessage: string | null;
    createdAt: string;
    /** credits charged to the user for this completion (chat replies only; null when not charged) */
    creditsSen?: number | null;
    gatewayId?: string | null;
    egressMode?: string | null;
    routeCategory?: string | null;
    upstreamRequestId?: string | null;
    errorCategory?: string | null;
  }[];
};
