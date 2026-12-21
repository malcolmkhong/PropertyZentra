# src/features/owner-analytics/
> L2 | Parent: .claude/CLAUDE.md

Owner analytics feature. `types.ts` defines the dashboard payload contract and selectable ranges without imports so client components can read it. `aggregate.ts` owns every read: it counts `User` and `Property` rows, aggregates `AiUsageLog` calls, tokens, cached tokens from `meta.cachedTokens`, provider-priced USD and configured-rate MYR estimates, provider/model breakdowns, daily and monthly Malaysia-time trends, and counts assistant `ChatMessage` replies, `AiMemory` facts and writes, memory `retrieved` events, and `KbDocument`/`KbChunk`/`KbChange` rows. Each metric names its table; unavailable metrics stay `null` with a reason in `warnings` instead of a fabricated zero. `index.ts` is the single entry point for consumers.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
