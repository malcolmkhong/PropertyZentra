# tests/integration/ai/
> L2 | Parent: ../CLAUDE.md

AI provider/gateway runtime integration tests. They use the real database, custom provider service
and provider config store with a mocked external transport fetch, so no external provider network
call is made. This proves internal runtime integration, not live provider behavior.

- `action-revalidation.integration.test.ts`: stored AI action revalidation against real DB policy — success, tampered args, role mismatch, suspended account, matrix change, assistant off and inactive LPEPH all checked before a write.
- `custom-provider-runtime.integration.test.ts`: custom provider encryption, direct and Cloudflare Gateway execution paths, fail-closed missing gateway, Anthropic protocol, native Cloudflare Workers AI dispatch, ledger egress/upstream/error metadata and `ai_provider_update` tool persistence.
- `model-catalog.integration.test.ts`: canonical model catalog — provider sync upsert, gateway discovery routing, runtime enablement/availability/direct-execution blocking, fast/strong pricing tiers, role assignment filtering, diagnostics issues, sync preservation of admin controls and provider deletion cleanup.
- `memory-lifecycle.integration.test.ts`: M1 memory lifecycle contracts against real rows — token-cap packing with clipping/skipping, scoped retrieval usage counters without edit-timestamp drift, and category expiry policy.
- `memory-consolidation.integration.test.ts`: M2 memory consolidation contracts against real rows — revision snapshots, ADD/UPDATE/MERGE/SUPERSEDE/NOOP and tombstone rejection, strict candidate parsing, post-turn text-only extraction, and provider `memory:extract` routing with mocked transport fetch.
- `memory-retrieval.integration.test.ts`: M3 retrieval/context/feedback contracts against real rows — query-aware layered scoring and budget, read-only lookup, returned/source/feedback audit metadata safety, safe reply-chip metadata (ids/layer/source only), agent private plus agency read rules, fenced summary/memory chat-flow eval via the real chat engine with stub completion, and deterministic plus optional provider `chat:summarize` compaction with mocked transport fetch.
- `memory-evals.integration.test.ts`: M4 golden eval and metrics contracts against real rows — 12 golden scenarios pass and clean up, stored eval report feeds metrics, shadow activation stays draft-only, and metrics aggregate extraction/conflict/stale/retrieval/token/feedback/shadow/eval signals.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
