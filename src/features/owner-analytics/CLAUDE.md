# src/features/owner-analytics/
> L2 | Parent: src/CLAUDE.md

Owner analytics feature. `types.ts` defines the dashboard payload contract and the selectable ranges, and stays free of imports so a client component can read it. `aggregate.ts` owns every read: it counts `User` and `Property` rows, sums `AiUsageLog` calls, tokens and cost, counts `AiMemory` facts and `AiMemoryEvent` writes, and counts `KbDocument`, `KbChunk` and `KbChange` rows. Each metric states the table behind it. A metric with no reliable source comes back `null` with a reason in `warnings` rather than a zero: memory reads and knowledge retrievals have no log table, cost sums cover only provider-priced calls, and token sums cover only the calls that recorded tokens. A table missing from the deployed database blanks its whole section instead of failing the request. `index.ts` is the single entry point for consumers.
[PROTOCOL]: Update this header on change, then check CLAUDE.md
