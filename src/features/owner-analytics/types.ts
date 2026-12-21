/**
 * [INPUT]: depends on no runtime modules; declares the owner-analytics payload contract
 * [OUTPUT]: exports ANALYTICS_RANGE_KEYS, AnalyticsRangeKey and the section payload types
 * [POS]: client-safe contract shared by the analytics API route and the admin dashboard; carries no database code
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

/** Time windows the dashboard aggregates over. "all" drops the window filter. */
export const ANALYTICS_RANGE_KEYS = ["7d", "30d", "90d", "all"] as const;

export type AnalyticsRangeKey = (typeof ANALYTICS_RANGE_KEYS)[number];

/** Every section states whether its tables could be read. "note" explains an unavailable section. */
export type SectionStatus = {
  available: boolean;
  note: string | null;
};

/** One labelled count, used for the breakdown tables. */
export type CountBucket = { key: string; count: number };

/** AI spend for one provider inside the window. */
export type ProviderUsage = {
  providerId: string;
  providerLabel: string;
  requests: number;
  pricedRequests: number;
  totalTokens: number;
  cachedTokens: number;
  costUsd: number;
};

/** AI spend for one provider/model pair inside the window. */
export type ModelUsage = {
  providerId: string;
  providerLabel: string;
  model: string;
  requests: number;
  pricedRequests: number;
  totalTokens: number;
  cachedTokens: number;
  costUsd: number;
};

/** One daily or monthly usage bucket. */
export type UsageTrendPoint = {
  bucket: string;
  requests: number;
  totalTokens: number;
  costUsd: number;
};

/** One recent row of the AI usage ledger. */
export type RecentUsage = {
  id: string;
  providerLabel: string;
  model: string;
  operation: string;
  status: string;
  totalTokens: number | null;
  costUsd: number | null;
  pricingKnown: boolean;
  createdAt: string;
};

/** Platform and AI counters read from the usage ledger. */
export type UsageSection = SectionStatus & {
  requests: number | null;
  successful: number | null;
  errors: number | null;
  cancelled: number | null;
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  rowsWithTokenData: number | null;
  costUsd: number | null;
  costMyr: number | null;
  usdToMyr: number | null;
  pricedRequests: number | null;
  unpricedRequests: number | null;
  averageDurationMs: number | null;
  messages: number | null;
  cachedTokens: number | null;
  rowsWithCachedTokenData: number | null;
  byProvider: ProviderUsage[];
  byModel: ModelUsage[];
  dailyTrend: UsageTrendPoint[];
  monthlyTrend: UsageTrendPoint[];
  recent: RecentUsage[];
};

/** People and listing counts. */
export type AccountsSection = SectionStatus & {
  users: number | null;
  usersByRole: CountBucket[];
  usersByStatus: CountBucket[];
  usersNewInRange: number | null;
  properties: number | null;
  propertiesByStatus: CountBucket[];
  propertiesByListingType: CountBucket[];
  propertiesNewInRange: number | null;
};

/** Memory facts and the audit trail that records writes. */
export type MemorySection = SectionStatus & {
  facts: number | null;
  factsByStatus: CountBucket[];
  factsByNamespace: CountBucket[];
  events: number | null;
  writes: number | null;
  adminAccessEvents: number | null;
  eventsByAction: CountBucket[];
  reads: number | null;
};

/** Knowledge base size and change history. */
export type KnowledgeSection = SectionStatus & {
  documents: number | null;
  documentsByStatus: CountBucket[];
  documentsByScope: CountBucket[];
  chunks: number | null;
  changes: number | null;
  changesByAction: CountBucket[];
  reads: number | null;
};

/** Counts from the window that precedes the current one, used for growth deltas. */
export type PreviousWindow = {
  requests: number | null;
  totalTokens: number | null;
  costUsd: number | null;
  newUsers: number | null;
  newProperties: number | null;
};

/** The full dashboard payload returned by GET /api/admin/data/analytics. */
export type OwnerAnalytics = {
  generatedAt: string;
  range: { key: AnalyticsRangeKey; days: number | null; from: string | null; to: string };
  previous: PreviousWindow | null;
  accounts: AccountsSection;
  usage: UsageSection;
  memory: MemorySection;
  knowledge: KnowledgeSection;
  warnings: string[];
};
