# src/lib/ai/
> L2 | Parent: ../../../.claude/CLAUDE.md

Server and client AI subsystem: contracts, gateway routing, provider configuration, model discovery, chat engine, tools, prompts and policy. Read the submodule map before entering any nested folder.

## Core routing and configuration

- `contracts/`: neutral protocol, gateway and runtime-configuration contracts; no orchestration code.
- `gateway/`: gateway adapters and registry; owns gateway environment, auth headers, route resolution and setup diagnostics.
- `providers/`: client-safe presets/model metadata/pricing plus server-only custom-provider persistence and credential encryption.
- `runtime.ts`: single completion, connection-test and model-sync entry point; runs `checkAiReadiness()` before provider work (config/model setup failures stop without an ERROR usage-ledger row), resolves egress policy, dispatches OpenAI/Anthropic/Workers AI adapters, writes usage ledger with egress/error/upstream metadata and cost rows, and fires non-blocking metadata-only PostHog `$ai_generation` capture (content only with `AI_CONTENT_DIAGNOSTICS`, never for admins).
- `runtime-config.ts`: runtime mode, provider configuration resolution, gateway routing via `egress.ts`, setup-problem text and the shared `checkAiReadiness()` gate reused by chat, copilots, workflows, summaries and `runAiCompletion`; re-exports neutral runtime types.
- `egress.ts`: explicit completion/discovery egress policy (active gateway, native-direct or documented direct reason); decides discovery gateway routing from provider strategy + `AiGatewayRoute`.
- `provider-config.ts`: server-only normalized provider configuration store (`AiProviderConfig` + `AiProviderCredential`) for base URL, model, cache, connection state and runtime resolution; runtime model lists are derived from `model-catalog.ts`; legacy Setting JSON is read-only fallback.
- `model-catalog.ts`: canonical runtime model catalog over `AiModelCatalogue`; owns discovery upsert/precedence, runtime enablement/availability/role/tier/pricing lookups, admin controls and provider cleanup.
- `provider-credentials.ts`: single encrypted credential store over `AiProviderCredential` with key version and masking helpers.
- `provider-config-lock.ts`: PostgreSQL advisory-lock transaction boundary for provider-config, credential and custom-provider mutations.
- `platform-selection.ts`: selected platform provider store over `AiProviderSelection`; settings writes, AI tools and runtime read selection here.
- `errors.ts`: AI error redaction helper; removes URLs and credential-looking tokens from persisted/displayed errors.
- `error-taxonomy.ts`: canonical AI error categories (`config`, `auth`, `rate_limit`, `upstream`, `network`, `timeout`, `cancelled`, etc.) and retryability; shared by runtime ledger, discovery retry, connection test and UI.
- `retry.ts`: bounded retry helper for safe idempotent discovery/read requests; completion POSTs stay parameter-only retry because they are non-idempotent.
- `diagnostics.ts`: single AI configuration diagnostic (gateway, provider, credential, URL, selected model) behind `/api/admin/ai/diagnostics`; the route returns the diagnostic plus `system` from `src/lib/core/pipeline-status.ts`.
- `usage-types.ts`: client-safe AI usage payload contract (`UsagePayload`, `UsageModelPayload`); shared by `/api/admin/ai/usage`, Settings usage ledger and the model dashboard.
- `url-safety.ts`: server-only public HTTPS URL guard with literal host blocking, DNS resolution checks, reserved test-domain handling and centralized `safeFetch` with bounded validated redirects.
- `model-discovery.ts`: OpenAI/Anthropic-compatible model listing with pagination, bounded retry, classified errors, auth-strategy headers and optional gateway discovery egress.
- `ai-incident.ts`: automatic outage classification and incident state.
- `action-runner.ts`: stored AI action revalidation and execution.
- `permission-catalog.ts`: permission matrix catalog.
- `permissions.ts`: AI permission helpers.

## Chat and orchestration

- `chat-answer.ts`: answer assembly.
- `chat-assistant.ts`: assistant resolution.
- `chat-attachments.ts`: attachment validation.
- `chat-blocks.ts`: ChatBlock store and operations.
- `chat-checks.ts`: chat checks.
- `chat-completion.ts`: chat completion wrapper and usage wiring.
- `chat-engine.ts`: chat turn tool loop; creates one trace id per turn and emits `$ai_span` events for tool steps with metadata-only content unless `AI_CONTENT_DIAGNOSTICS` is active.
- `chat-facts.ts`: platform fact lookup.
- `chat-guards.ts`: chat guards.
- `chat-history.ts`: chat history handling; starts at USER boundaries, preserves the latest tool/approval exchange and fences stored attachments/tool results.
- `chat-context.ts`: pure reply context/citation contracts (`ChatContextMeta`, `ChatKnowledgeMeta`, `ChatKnowledgeSource`) and shared prompt-token estimate.
- `chat-language.ts`: language detection and labels.
- `chat-live-reasoning.ts`: live reasoning stream wiring.
- `chat-memory-context.ts`: membership-resolved memory scope, retrieval and prompt context.
- `chat-policy.ts`: chat tool policy checks.
- `chat-posts.ts`: chat post formatting.
- `chat-protocol.ts`: chat protocol types.
- `chat-replies.ts`: reply formatting.
- `chat-steps.ts`: chat step orchestration.
- `chat-stop.ts`: stop/cancel handling.
- `chat-throttle.ts`: chat throttling.
- `chat-turn.ts`: one chat request lifecycle; validates input/policy/consent, session/context and base AI readiness, resolves model/credits and rechecks selected-model readiness, then reserves quota and writes the session/message; records `ai:runtime` outcomes; `PreparedTurn` carries `memoryPostTurn` and `summaryPostTurn` flags, and the reply body reports `memoryPending`.
- `page-links.ts`: admin page links used in chat responses.
- `prompt-safety.ts`: untrusted-data boundary screening and fencing.

## Submodules

- `adapters/`: protocol-only wire adapters for OpenAI, Anthropic and native Cloudflare Workers AI (`cloudflare-workers-ai.ts`); shared request/meta capture lives in `shared.ts`.
- `assistants/`: Console, Agent and PropertyZentra assistant profiles, routing, models and billing.
- `discovery/`: Cloudflare Workers AI model discovery and pricing-catalogue sync.
- `policy/`: central authorization policy kernel.
- `prompts/`: system prompt builders and core prompt sections.
- `tools/`: tool catalog, catalog gate, previews and executors.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
