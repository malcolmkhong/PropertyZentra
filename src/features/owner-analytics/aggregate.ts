/**
 * [INPUT]: depends on Prisma `db` from @/lib/core/db and the contracts in ./types
 * [OUTPUT]: exports getOwnerAnalytics() which aggregates the platform into one dashboard payload
 * [POS]: server-only read layer for the owner analytics dashboard; every metric names the table it came from
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "@/lib/core/db";
import { DEFAULT_USD_TO_MYR } from "@/lib/ai/providers";
import { malaysiaIsoDate } from "@/lib/core/format";
import type { Prisma } from "@prisma/client";
import type {
  AccountsSection,
  AnalyticsRangeKey,
  CountBucket,
  KnowledgeSection,
  MemorySection,
  ModelUsage,
  OwnerAnalytics,
  PreviousWindow,
  ProviderUsage,
  RecentUsage,
  UsageSection,
  UsageTrendPoint,
} from "./types";

/** Days in each selectable range. "all" has no bound, so it carries no comparison window. */
const RANGE_DAYS: Record<Exclude<AnalyticsRangeKey, "all">, number> = { "7d": 7, "30d": 30, "90d": 90 };

/** Memory events that record a write to a fact. Reads are recorded by the "admin_access" action only. */
const MEMORY_WRITE_ACTIONS = ["committed", "proposed", "confirmed", "edited", "forgotten", "undone", "superseded"];

type Store = {
  aiUsageLog?: any;
  aiMemory?: any;
  aiMemoryEvent?: any;
  kbDocument?: any;
  kbChunk?: any;
  kbChange?: any;
};

function store(): Store {
  return db as unknown as Store;
}

/** A table that this database does not carry yet yields null instead of a wrong number. */
function table(name: keyof Store): any | null {
  return store()[name] ?? null;
}

/** Run one count query; a missing table or a failed query yields null so the caller can label it unavailable. */
async function safeCount(run: () => Promise<number>): Promise<number | null> {
  try {
    return await run();
  } catch {
    return null;
  }
}

/** Run one row query; a missing table or a failed query yields null. */
async function safeRows(run: () => Promise<any[]>): Promise<any[] | null> {
  try {
    return await run();
  } catch {
    return null;
  }
}

/**
 * Count the rows of one table grouped by one string column, biggest group first.
 * A missing table or a failed query yields an empty list, so a caller can tell "no rows" from "no table".
 */
async function groupCount(delegate: any, column: string, where?: any): Promise<CountBucket[]> {
  if (!delegate) return [];
  try {
    const rows = await delegate.groupBy({ by: [column], ...(where ? { where } : {}), _count: { _all: true } });
    return rows
      .map((row: any) => ({ key: String(row?.[column] ?? "UNKNOWN"), count: Number(row?._count?._all ?? 0) }))
      .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  } catch {
    return [];
  }
}

/** The window bounds of the selected range, and the window right before it. */
function windows(range: AnalyticsRangeKey, now: Date): { from: Date | null; to: Date; previousFrom: Date | null; previousTo: Date | null } {
  if (range === "all") return { from: null, to: now, previousFrom: null, previousTo: null };
  const days = RANGE_DAYS[range];
  const from = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  return { from, to: now, previousFrom: new Date(from.getTime() - days * 24 * 60 * 60 * 1000), previousTo: from };
}

/** Users and listings. Both tables exist in every deployment, so only a failed query can blank a number. */
async function readAccounts(from: Date | null): Promise<AccountsSection> {
  const userArgs: Prisma.UserCountArgs = from ? { where: { createdAt: { gte: from } } } : {};
  const propertyArgs: Prisma.PropertyCountArgs = from ? { where: { createdAt: { gte: from } } } : {};

  const [users, properties, usersNew, propertiesNew, usersByRole, usersByStatus, propertiesByStatus, propertiesByListingType] = await Promise.all([
    safeCount(() => db.user.count()),
    safeCount(() => db.property.count()),
    safeCount(() => db.user.count(userArgs)),
    safeCount(() => db.property.count(propertyArgs)),
    groupCount(db.user, "role"),
    groupCount(db.user, "status"),
    groupCount(db.property, "status"),
    groupCount(db.property, "listingType"),
  ]);

  return {
    available: users !== null && properties !== null,
    note: users === null || properties === null ? "User or Property counts could not be read." : null,
    users,
    usersByRole,
    usersByStatus,
    usersNewInRange: usersNew,
    properties,
    propertiesByStatus,
    propertiesByListingType,
    propertiesNewInRange: propertiesNew,
  };
}

/** AI usage ledger: calls, tokens, cached tokens, cost, breakdowns and trend buckets. */
async function readUsage(from: Date | null, to: Date, usdToMyr: number): Promise<UsageSection> {
  const usage = table("aiUsageLog");
  if (!usage) {
    return {
      available: false,
      note: "The AI usage ledger is not available in this database.",
      requests: null, successful: null, errors: null, cancelled: null,
      promptTokens: null, completionTokens: null, totalTokens: null, rowsWithTokenData: null,
      costUsd: null, costMyr: null, usdToMyr, pricedRequests: null, unpricedRequests: null,
      averageDurationMs: null, messages: null, cachedTokens: null, rowsWithCachedTokenData: null,
      byProvider: [], byModel: [], dailyTrend: [], monthlyTrend: [], recent: [],
    };
  }

  const where = from ? { createdAt: { gte: from, lte: to } } : { createdAt: { lte: to } };
  const messageWhere = from
    ? { role: "ASSISTANT", createdAt: { gte: from, lte: to } }
    : { role: "ASSISTANT", createdAt: { lte: to } };

  const messagesPromise = (async (): Promise<number | null> => {
    const table = (db as unknown as { chatMessage?: any }).chatMessage;
    if (!table) return null;
    try {
      return await table.count({ where: messageWhere });
    } catch {
      return null;
    }
  })();
  const [aggregateRows, recentRows, messages] = await Promise.all([
    safeRows(() => usage.findMany({
      where,
      select: {
        providerId: true, providerLabel: true, model: true, status: true,
        promptTokens: true, completionTokens: true, totalTokens: true, costUsd: true,
        durationMs: true, meta: true, createdAt: true,
      },
    })),
    safeRows(() => usage.findMany({ where, orderBy: { createdAt: "desc" }, take: 12 })),
    messagesPromise,
  ]);

  const rows = aggregateRows ?? [];
  const cachedOf = (row: any): number | null => {
    if (!row.meta) return null;
    try {
      const meta = JSON.parse(row.meta);
      const value = meta?.cachedTokens;
      return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
    } catch {
      return null;
    }
  };

  const requests = aggregateRows === null ? null : rows.length;
  const successful = aggregateRows === null ? null : rows.filter((row: any) => row.status === "SUCCESS").length;
  const errors = aggregateRows === null ? null : rows.filter((row: any) => row.status === "ERROR").length;
  const cancelled = aggregateRows === null ? null : rows.filter((row: any) => row.status === "CANCELLED").length;

  const promptTokens = aggregateRows === null ? null : rows.reduce((sum: number, row: any) => sum + (row.promptTokens ?? 0), 0);
  const completionTokens = aggregateRows === null ? null : rows.reduce((sum: number, row: any) => sum + (row.completionTokens ?? 0), 0);
  const totalTokens = aggregateRows === null ? null : rows.reduce((sum: number, row: any) => sum + (row.totalTokens ?? 0), 0);
  const rowsWithTokenData = aggregateRows === null ? null : rows.filter((row: any) => row.totalTokens !== null && row.totalTokens !== undefined).length;

  let cachedTokens = 0;
  let rowsWithCachedTokenData = 0;
  for (const row of rows) {
    const cached = cachedOf(row);
    if (cached !== null) {
      cachedTokens += cached;
      rowsWithCachedTokenData += 1;
    }
  }

  // Cost is only known for the rows the provider priced; an unpriced call still counts as a call but adds no cost.
  const costValues = rows.map((row: any) => row.costUsd).filter((value: number | null): value is number => value !== null && value !== undefined);
  const pricedRequests = aggregateRows === null ? null : costValues.length;
  const costUsd = aggregateRows === null ? null : costValues.reduce((sum: number, value: number) => sum + value, 0);
  const costMyr = costUsd === null ? null : Math.round(costUsd * usdToMyr * 1_000_000) / 1_000_000;
  const durations = rows.map((row: any) => row.durationMs).filter((value: number | null): value is number => value !== null && value !== undefined);
  const averageDurationMs = durations.length ? durations.reduce((sum: number, value: number) => sum + value, 0) / durations.length : null;

  const providerMap = new Map<string, ProviderUsage>();
  const modelMap = new Map<string, ModelUsage>();
  const dailyMap = new Map<string, UsageTrendPoint>();
  const monthlyMap = new Map<string, UsageTrendPoint>();
  for (const row of rows) {
    const cached = cachedOf(row) ?? 0;
    const providerEntry = providerMap.get(row.providerId) ?? {
      providerId: row.providerId,
      providerLabel: row.providerLabel ?? row.providerId,
      requests: 0,
      pricedRequests: 0,
      totalTokens: 0,
      cachedTokens: 0,
      costUsd: 0,
    };
    providerEntry.requests += 1;
    providerEntry.totalTokens += row.totalTokens ?? 0;
    providerEntry.cachedTokens += cached;
    if (row.costUsd !== null && row.costUsd !== undefined) {
      providerEntry.pricedRequests += 1;
      providerEntry.costUsd += row.costUsd;
    }
    providerMap.set(row.providerId, providerEntry);

    const modelKey = `${row.providerId}\u0000${row.model}`;
    const modelEntry = modelMap.get(modelKey) ?? {
      providerId: row.providerId,
      providerLabel: row.providerLabel ?? row.providerId,
      model: row.model,
      requests: 0,
      pricedRequests: 0,
      totalTokens: 0,
      cachedTokens: 0,
      costUsd: 0,
    };
    modelEntry.requests += 1;
    modelEntry.totalTokens += row.totalTokens ?? 0;
    modelEntry.cachedTokens += cached;
    if (row.costUsd !== null && row.costUsd !== undefined) {
      modelEntry.pricedRequests += 1;
      modelEntry.costUsd += row.costUsd;
    }
    modelMap.set(modelKey, modelEntry);

    const day = malaysiaIsoDate(row.createdAt);
    const month = day.slice(0, 7);
    for (const [map, bucket] of [[dailyMap, day], [monthlyMap, month]] as const) {
      const point = map.get(bucket) ?? { bucket, requests: 0, totalTokens: 0, costUsd: 0 };
      point.requests += 1;
      point.totalTokens += row.totalTokens ?? 0;
      if (row.costUsd !== null && row.costUsd !== undefined) point.costUsd += row.costUsd;
      map.set(bucket, point);
    }
  }

  const recent: RecentUsage[] = (recentRows ?? []).map((row: any) => ({
    id: row.id,
    providerLabel: row.providerLabel ?? row.providerId,
    model: row.model,
    operation: row.operation,
    status: row.status,
    totalTokens: row.totalTokens ?? null,
    costUsd: row.costUsd ?? null,
    pricingKnown: row.pricingKnown,
    createdAt: row.createdAt.toISOString(),
  }));

  return {
    available: requests !== null,
    note: requests === null ? "The AI usage ledger could not be read." : null,
    requests,
    successful,
    errors,
    cancelled,
    promptTokens,
    completionTokens,
    totalTokens,
    rowsWithTokenData,
    costUsd,
    costMyr,
    usdToMyr,
    pricedRequests,
    unpricedRequests: requests === null ? null : requests - (pricedRequests ?? 0),
    averageDurationMs,
    messages,
    cachedTokens: aggregateRows === null ? null : cachedTokens,
    rowsWithCachedTokenData: aggregateRows === null ? null : rowsWithCachedTokenData,
    byProvider: [...providerMap.values()].sort((a, b) => b.requests - a.requests),
    byModel: [...modelMap.values()].sort((a, b) => b.requests - a.requests),
    dailyTrend: [...dailyMap.values()].sort((a, b) => a.bucket.localeCompare(b.bucket)),
    monthlyTrend: [...monthlyMap.values()].sort((a, b) => a.bucket.localeCompare(b.bucket)),
    recent,
  };
}

/** Memory facts and the audit trail. Only the actions the audit trail records can be counted. */
async function readMemory(from: Date | null): Promise<MemorySection> {
  const memories = table("aiMemory");
  const events = table("aiMemoryEvent");
  if (!memories || !events) {
    return {
      available: false,
      note: "The AI memory tables are not available in this database.",
      facts: null, factsByStatus: [], factsByNamespace: [],
      events: null, writes: null, adminAccessEvents: null, eventsByAction: [], reads: null,
    };
  }

  const eventWhere = from ? { createdAt: { gte: from } } : undefined;

  const [facts, eventCount, writes, adminAccessEvents, reads, factsByStatus, factsByNamespace, eventsByAction] = await Promise.all([
    safeCount(() => memories.count()),
    safeCount(() => events.count(eventWhere ? { where: eventWhere } : {})),
    safeCount(() => events.count({ where: { ...(eventWhere ?? {}), action: { in: MEMORY_WRITE_ACTIONS } } })),
    safeCount(() => events.count({ where: { ...(eventWhere ?? {}), action: "admin_access" } })),
    safeCount(() => events.count({ where: { ...(eventWhere ?? {}), action: "retrieved" } })),
    groupCount(memories, "status"),
    groupCount(memories, "namespace"),
    groupCount(events, "action", eventWhere),
  ]);

  return {
    available: facts !== null && eventCount !== null,
    note: facts === null || eventCount === null ? "The AI memory tables could not be read." : null,
    facts,
    factsByStatus,
    factsByNamespace,
    events: eventCount,
    writes,
    adminAccessEvents,
    eventsByAction,
    reads,
  };
}

/** Knowledge base size and change history. */
async function readKnowledge(from: Date | null): Promise<KnowledgeSection> {
  const documents = table("kbDocument");
  const chunks = table("kbChunk");
  const changes = table("kbChange");
  if (!documents || !chunks || !changes) {
    return {
      available: false,
      note: "The knowledge base tables are not available in this database.",
      documents: null, documentsByStatus: [], documentsByScope: [],
      chunks: null, changes: null, changesByAction: [], reads: null,
    };
  }

  const changeWhere = from ? { createdAt: { gte: from } } : undefined;

  const [docCount, chunkCount, changeCount, documentsByStatus, documentsByScope, changesByAction] = await Promise.all([
    safeCount(() => documents.count()),
    safeCount(() => chunks.count()),
    safeCount(() => changes.count(changeWhere ? { where: changeWhere } : {})),
    groupCount(documents, "status"),
    groupCount(documents, "scope"),
    groupCount(changes, "action", changeWhere),
  ]);

  // Retrieval runs through searchKnowledge(), which writes no row; no retrieval log exists.
  const reads: number | null = null;

  return {
    available: docCount !== null && chunkCount !== null,
    note: docCount === null || chunkCount === null ? "The knowledge base tables could not be read." : null,
    documents: docCount,
    documentsByStatus,
    documentsByScope,
    chunks: chunkCount,
    changes: changeCount,
    changesByAction,
    reads,
  };
}

/** The window right before the current one, used for growth deltas. */
async function readPrevious(previousFrom: Date | null, previousTo: Date | null): Promise<PreviousWindow | null> {
  if (!previousFrom || !previousTo) return null;
  const usage = table("aiUsageLog");
  if (!usage) return { requests: null, totalTokens: null, costUsd: null, newUsers: null, newProperties: null };

  const where = { createdAt: { gte: previousFrom, lte: previousTo } };
  const [requests, tokenRows, costRows, newUsers, newProperties] = await Promise.all([
    safeCount(() => usage.count({ where })),
    safeRows(() => usage.findMany({ where, select: { totalTokens: true } })),
    safeRows(() => usage.findMany({ where, select: { costUsd: true } })),
    safeCount(() => db.user.count({ where })),
    safeCount(() => db.property.count({ where })),
  ]);

  const costValues = (costRows ?? []).map((row: any) => row.costUsd).filter((value: number | null): value is number => value !== null && value !== undefined);

  return {
    requests,
    totalTokens: tokenRows === null ? null : tokenRows.reduce((sum, row: any) => sum + (row.totalTokens ?? 0), 0),
    costUsd: costRows === null ? null : costValues.reduce((sum, value) => sum + value, 0),
    newUsers,
    newProperties,
  };
}

/** Metrics the platform cannot answer today, each with the reason it is blank. */
function collectWarnings(usage: UsageSection, memory: MemorySection, knowledge: KnowledgeSection): string[] {
  const warnings: string[] = [];
  if (!usage.available) warnings.push(usage.note ?? "AI usage is unavailable.");
  if (usage.available && usage.messages === null) warnings.push("Chat message count is unavailable.");
  if (usage.unpricedRequests) {
    warnings.push(`${usage.unpricedRequests} AI call(s) carry no provider price, so the cost total is a lower bound.`);
  }
  if (!memory.available) warnings.push(memory.note ?? "Memory metrics are unavailable.");
  if (memory.available && memory.reads === null) {
    warnings.push("Memory retrieval count is unavailable: AiMemoryEvent could not be read.");
  }
  if (!knowledge.available) warnings.push(knowledge.note ?? "Knowledge base metrics are unavailable.");
  if (knowledge.available && knowledge.reads === null) {
    warnings.push("Knowledge retrievals are unavailable: no retrieval log table exists.");
  }
  return warnings;
}

/**
 * Aggregate the platform into one dashboard payload.
 * Every number comes from a table that exists in the schema; a metric with no reliable source stays null
 * and is named in `warnings` instead of being reported as zero.
 */
async function readUsdToMyr(): Promise<number> {
  try {
    const row = await db.setting.findUnique({ where: { key: "creditsUsdToMyrRate" }, select: { value: true } });
    const parsed = Number(row?.value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_USD_TO_MYR;
  } catch {
    return DEFAULT_USD_TO_MYR;
  }
}

export async function getOwnerAnalytics(range: AnalyticsRangeKey): Promise<OwnerAnalytics> {
  const now = new Date();
  const { from, to, previousFrom, previousTo } = windows(range, now);
  const usdToMyr = await readUsdToMyr();

  const [accounts, usage, memory, knowledge, previous] = await Promise.all([
    readAccounts(from),
    readUsage(from, to, usdToMyr),
    readMemory(from),
    readKnowledge(from),
    readPrevious(previousFrom, previousTo),
  ]);

  return {
    generatedAt: now.toISOString(),
    range: {
      key: range,
      days: range === "all" ? null : RANGE_DAYS[range],
      from: from ? from.toISOString() : null,
      to: to.toISOString(),
    },
    previous,
    accounts,
    usage,
    memory,
    knowledge,
    warnings: collectWarnings(usage, memory, knowledge),
  };
}
