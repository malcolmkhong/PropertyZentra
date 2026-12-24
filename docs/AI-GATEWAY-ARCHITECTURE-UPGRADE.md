# AI Gateway Architecture Upgrade Tracker

Status: temporary plan — awaiting owner approval  
Created: 2026-12-23  
Scope: AI gateway, provider, model, configuration, credential, discovery and observability architecture  
Related: `ARCHITECTURE.md`, `docs/AI-ASSISTANTS.md`, `DEPLOYMENT.md`, `docs/PRODUCTION-ENGINEERING-PRINCIPLES.md`, `docs/REMAINING-TASKS.md`  
Cleanup: this is a temporary tracker. Delete it after all phases are complete and permanent source-of-truth docs are updated.

## Objective

Make the AI layer follow clear ports-and-adapters boundaries:

- Gateway routing stays independent of provider and model definitions.
- Provider definitions describe vendor API identity, protocol, auth and behavior.
- Model metadata has one canonical source of truth.
- Configuration and credentials have transactional integrity and one storage path.
- All provider egress has one security, validation, error and observability policy.
- The current Cloudflare AI Gateway + custom MiniMax setup works immediately and remains the live reference during the upgrade.

## Non-goals

- Do not add a new cron job without owner approval.
- Do not add new infrastructure while existing Postgres, Cloudflare Gateway and Vercel runtime meet the requirement.
- Do not rewrite the chat engine, memory system, billing or tool permission model in this upgrade.
- Do not break the existing `provider:model` reference format or current assistant model selections.
- Do not preserve obsolete compatibility fields longer than the safe migration window.

## Verified baseline — 2026-12-23

Working:

- Cloudflare gateway `minimax` and custom provider `custom-minimax` route requests successfully.
- `POST /v1/<account>/minimax/custom-minimax/v1/chat/completions` with `MiniMax-M2.5` returned HTTP 200 with valid choices.
- `CLOUDFLARE_AI_GATEWAY_TOKEN` authenticates against the real gateway.
- `MINIMAX_API_KEY` is present locally and works through the gateway.

Broken or incomplete:

- `.env` `CLOUDFLARE_AI_GATEWAY_BASE_URL` is still the template `https://gateway.ai.cloudflare.com/v1/ACCOUNT_ID/GATEWAY_ID`, causing HTTP 401.
- App database has no configured AI provider: `aiProvider` empty, `aiProviderConfig.providers` empty, zero `AiCustomProvider` rows.
- The app runtime does not read `MINIMAX_API_KEY` from `.env`; provider keys are stored encrypted by the app configuration flow.
- Local `AI_RUNTIME_MODE=dev-direct` bypasses the gateway; production forces gateway mode.
- Static MiniMax preset lists deprecated `MiniMax-M2` and `MiniMax-Text-01`; use `MiniMax-M2.5`.
- Cloudflare API token cannot list custom providers (403) but inference runtime does not require that permission.
- Current architecture has boundary leaks: generic gateway contract reads a Cloudflare env var; runtime hardcodes a Cloudflare setup error; provider records store Cloudflare-specific `gatewayProviderPath`; provider config is a non-transactional JSON Setting blob; model data is split across presets, provider caches, catalogue table and code tables.

## Target architecture

```text
src/lib/ai/
  contracts/                 neutral types only: provider, model, gateway, route, errors
  gateway/
    registry.ts              selects adapter by AI_GATEWAY_ID; no concrete adapter imports
    adapters/                one module per gateway; owns env, auth headers, URL/path rules
  providers/
    presets.ts               static provider descriptors and capability metadata
    strategy/                provider-specific auth, discovery parsing, pricing and request hooks
  models/
    catalog.ts               canonical model registry service; capabilities, pricing, availability
  adapters/                  OpenAI-compatible and Anthropic-compatible wire protocols only
  runtime.ts                 orchestration: resolve config -> resolve egress -> wire adapter -> ledger
  services/                  provider config and credential mutations; transactional and audited
```

Ownership rules:

| Concern | Owner | Must not know |
| --- | --- | --- |
| Gateway environment, auth headers, URL prefixing | Gateway adapter | Provider implementation details or model pricing |
| Vendor API identity, wire protocol, discovery behavior | Provider descriptor / provider strategy | Gateway URL or gateway routing syntax |
| Model identity, capabilities, pricing, availability | Canonical model catalog | Request routing or gateway auth |
| Request execution and usage ledger | Runtime orchestrator | Cloudflare-specific env names or vendor special cases |
| Provider config and credential writes | Provider config service | Route handlers or AI tool argument parsing |

## Decisions to approve

| ID | Decision | Recommended choice | Reason |
| --- | --- | --- | --- |
| D1 | Gateway route ownership | Add `AiGatewayRoute` mapping per `gatewayId + providerId`; remove `gatewayProviderPath` from provider records after backfill | Switching gateways must not rewrite provider rows |
| D2 | Provider config persistence | Normalize `aiProviderConfig` and legacy selected-provider settings into transactional tables; remove JSON blob writes and dual-write mirrors | Prevents lost updates and stale caches |
| D3 | Credential storage | Single encrypted credential table with `keyVersion`; migrate both `aiProviderConfig` keys and `AiCustomProvider.encryptedApiKey` | Removes duplicate credential locations and supports rotation |
| D4 | Model source of truth | Evolve `AiModelCatalogue` into the canonical runtime model catalog; static presets seed defaults and fallback metadata | Avoid creating a fifth model store |
| D5 | Discovery egress | Route discovery through the same egress policy as completion where provider/gateway supports model listing; keep an explicit documented direct policy when not supported | Gateway must be a policy boundary, not an accidental partial path |
| D6 | Compatibility window | Keep legacy fields read-only for one migration release, backfill and verify, then drop; no big-bang deletion | Safe production migration |

## Phase 0 — Unblock current Cloudflare MiniMax setup

Goal: working AI path before structural changes.

- [ ] P0.1 Update `.env` and Vercel Production `CLOUDFLARE_AI_GATEWAY_BASE_URL` to `https://gateway.ai.cloudflare.com/v1/<CLOUDFLARE_ACCOUNT_ID>/minimax`; redeploy production after changing Vercel env. — local `.env` done; Vercel CLI token invalid, production env still needs owner update.
- [x] P0.2 Create app custom provider `minimax` in Admin → AI providers: `apiType=openai_compatible`, `gatewayProviderPath=custom-minimax/v1`, `baseUrl=https://api.minimaxi.com/v1`, encrypted MiniMax key, selected model `MiniMax-M2.5`.
- [x] P0.3 Select the provider in Admin → Settings → AI provider and verify `testAiConnection` succeeds through Cloudflare Gateway.
- [x] P0.4 Set local `AI_RUNTIME_MODE=gateway` for gateway verification; keep production gateway-only behavior unchanged.
- [x] P0.5 Record evidence without secrets: gateway route, HTTP status, model, provider id and timestamp.

Acceptance gate:

- Admin connection test succeeds with HTTP 200 through `custom-minimax/v1/chat/completions`.
- No secret appears in UI, logs, audit rows or errors.
- `.env` and Vercel Production contain the real gateway URL, not placeholder text.

## Phase 1 — Contract and boundary hardening

Goal: remove the clearest layer leaks without schema changes.

- [x] P1.1 Create neutral `src/lib/ai/contracts/` types; move gateway resolve types and runtime configuration contracts below both gateway and adapters.
- [x] P1.2 Remove `AiRuntimeConfig` import from wire adapters' shared module; break the conceptual `runtime -> adapters -> runtime` type cycle.
- [x] P1.3 Move gateway auth-header construction into each gateway adapter; remove Cloudflare environment reads from generic gateway types.
- [x] P1.4 Move gateway setup/config error text into the adapter contract; remove Cloudflare-specific strings and env names from `runtime-config.ts`.
- [x] P1.5 Extend `GatewayAdapter` readiness to return required-config errors; validate missing gateway token where the gateway requires authentication and fail closed at readiness time.
- [x] P1.6 Create one provider-configuration service used by admin routes and `ai_provider_update`; routes and AI tools must not call `loadProviderConfigFile` / `persistProviderConfigFile` directly.
- [x] P1.7 Add structured error classification and redaction: no full request URL or provider response body in user-facing or persisted error text; keep diagnostic detail in server-only logs.
- [x] P1.8 Add import-boundary lint/dependency rule; document allowed directions: runtime → contracts/adapters/gateway/providers/services; gateway → contracts only; providers → contracts; adapters → contracts.
- [x] P1.9 Add `src/lib/ai/CLAUDE.md` L2 module map and update affected L3 headers and `docs/AI-ASSISTANTS.md`.

Acceptance gate:

- Generic gateway files contain zero Cloudflare env names.
- `runtime-config.ts` contains no Cloudflare-specific setup message.
- Admin route and AI tool provider writes go through one service.
- Boundary lint catches forbidden imports; `bunx tsc --noEmit` passes.

## Phase 2 — Separate gateway routing from provider data

Goal: gateway-specific route data belongs to the gateway layer.

- [x] P2.1 Add Prisma model `AiGatewayRoute` with `gatewayId`, `providerId`, `providerPath`, timestamps and unique `(gatewayId, providerId)`.
- [x] P2.2 Backfill existing `AiCustomProvider.gatewayProviderPath` into `AiGatewayRoute` for the active gateway (`cloudflare`); verify row-by-row before cutover.
- [x] P2.3 Update Cloudflare adapter resolution to read the gateway route mapping; remove `gatewayProviderPath` from provider presets and runtime config. — runtime reads route mapping; legacy provider field remains as fallback.
- [x] P2.4 Change custom-provider admin UI/API: move gateway path management to gateway configuration; provider form only edits provider identity, protocol and base URL. — `/api/admin/ai/gateway-routes` and Gateway routes panel added; legacy path field removed from provider UI/API (DB column written empty only).
- [x] P2.5 Add gateway registry composition module; registry selects adapters without importing concrete Cloudflare implementation directly.
- [x] P2.6 Add provider protocol/auth capability descriptor to support future native Cloudflare/Workers AI models without changing generic runtime contracts. — `ProviderStrategy` hooks (`authHeaders`, `nativeDirect`, `discoveryViaGateway`) and `AiWireProtocol` (`openai`, `anthropic`, `cloudflare-workers-ai`) added in Phase 5; native Workers AI preset and adapter use them without generic runtime contract changes.
- [ ] P2.7 Keep legacy column read-only for one release if needed; remove it and its API fields after migration verification. — code never reads the column and writes empty only; DB column retained for compatibility window. Removal waits for production verification and a marked contract-phase migration.

Acceptance gate:

- Custom MiniMax route resolves identically after migration.
- Provider/custom-provider records contain no gateway-specific path.
- A second gateway adapter can be registered and selected without editing runtime or provider data.
- Migration rollback restores the prior mapping without data loss.

## Phase 3 — Transactional provider configuration and credential store

Goal: one safe source for provider state and credentials.

- [x] P3.1 Add normalized tables for provider entries, connection state/model cache and platform provider selection; replace the `aiProviderConfig` JSON blob and legacy `aiProvider*` reads. — `AiProviderConfig`, `AiProviderCredential` and `AiProviderSelection` migrated and backfilled; legacy Setting JSON/selection remain read-only pre-migration fallbacks.
- [x] P3.2 Add one encrypted credential table with provider key, ciphertext, `keyVersion`, timestamps and uniqueness per provider; migrate static-provider keys from `aiProviderConfig` and custom-provider keys from `AiCustomProvider`. — migration verified `custom_minimax` credential (`enc:v1:`, keyVersion 1); custom API no longer writes legacy key.
- [x] P3.3 Update provider config service writes to Prisma transactions with row lock or optimistic `version` guard; cover concurrent admin/API/tool updates. — `withProviderConfigLock` passes the transaction client to every config/custom/credential write; version increments; concurrent update integration test passes.
- [x] P3.4 Remove legacy `aiModelsCache` mirror and dual-write behavior; migrate any remaining readers. — mirror block removed from `syncAiModels`; runtime reads per-provider cache from `AiProviderConfig`.
- [x] P3.5 Add credential encryption versioning and rotation support; make decrypt failures fail closed and surface an admin action instead of silently converting to an empty key. — `keyVersion` stored and validated on read; unreadable/malformed ciphertext clears the key, sets error state and reports "replace the API key"; integration test passes. Re-encryption across secret versions remains a future admin maintenance action.
- [ ] P3.6 Remove plaintext legacy fallback after migration gate; encrypt or quarantine plaintext rows before startup proceeds. — migration gate complete (all live credential rows are `enc:v1:`); legacy plaintext passthrough in `secret-box.ts` and legacy columns remain during the one-release compatibility window.
- [x] P3.7 Update audit logs and admin views to use the single config/credential source; preserve masked previews only. — admin API/UI views use normalized config/credential state; tests assert no secret in responses or legacy rows.

Acceptance gate:

- Two concurrent updates to different fields of the same provider both persist; no lost update.
- Selected provider, key, base URL, model and connection state come from one transactionally consistent service.
- No plaintext provider key exists in any Setting or custom-provider row after migration.
- Custom provider setup and static provider setup use the same credential path.

## Phase 4 — Canonical model catalog and provider strategy separation

Goal: one model source and generic wire adapters.

- [x] P4.1 Evolve `AiModelCatalogue` into the canonical runtime model catalog keyed by provider and model; include capabilities, pricing, availability, roles and sync provenance. — `src/lib/ai/model-catalog.ts` owns catalog listing, discovery upsert, runtime state, controls and provider cleanup; `providerKey` stores runtime provider id.
- [x] P4.2 Migrate static `knownModels`, per-provider `modelsCache`, pricing overrides and catalogue dashboard rows into the canonical catalog; define deterministic conflict precedence. — migrations `20261224000020_backfill_model_catalog` and `20261224000030_catalog_selected_models` applied; static presets seed missing rows; discovery wins metadata/pricing; admin controls survive sync; legacy cache is fallback only when provider has zero catalog rows; manual/selected models are catalog rows too.
- [x] P4.3 Make provider `syncAiModels` upsert canonical rows and make Settings, assistant model choices, credit pricing and API usage read from the catalog. — sync writes catalog inside the provider-config transaction; runtime `resolveProviderRuntime`, Settings GET, `listModelChoices`, `assistantModelTiers`, `creditPriceFor` and runtime cost/availability read canonical state. Other provider completions still call the listing API directly (egress policy is Phase 5).
- [x] P4.4 Make the `/admin/ai/models` dashboard an actual runtime control for enablement, fast/strong roles and availability; remove or label duplicate dashboard data. — dashboard is canonical catalog panel; `isEnabled`/`isAvailable` control runtime lists and direct execution, `isDefaultFast`/`isDefaultStrong` drive Auto tiers and credit pricing, `assignedRoles` filter model visibility/selection by role (ADMIN/AGENT/USER).
- [x] P4.5 Introduce provider strategy hooks for auth headers, request decoration, discovery parsing and pricing shape; remove `providerId === "openrouter"` branches from wire adapters and model discovery.
- [x] P4.6 Update MiniMax metadata to current model IDs (`MiniMax-M2.5`) and mark deprecated IDs unavailable; keep admin-selected model IDs exact.
- [x] P4.7 Add tests proving a new provider preset needs no changes in OpenAI/Anthropic wire adapters. — `tests/phase0/ai-provider-parity.test.ts` covers synthetic future OpenAI/Anthropic presets; `tests/integration/ai/model-catalog.integration.test.ts` covers canonical catalog behavior.

Acceptance gate:

- One model query powers admin model list, assistant allowed models, pricing/tier resolution and runtime availability.
- OpenRouter-specific headers/pricing/network behavior lives in provider strategy, not generic wire transport.
- Deprecated MiniMax models are flagged; `MiniMax-M2.5` is selectable and priced correctly.
- Existing `provider:model` references continue to resolve.

## Phase 5 — Unified egress, security, reliability and observability

Goal: every AI request follows one enforceable boundary.

- [x] P5.1 Define explicit egress policy: completion, connection test and discovery each choose active gateway or documented direct path; no silent bypass. — `src/lib/ai/egress.ts` decides completion/connection-test and discovery modes; runtime config carries `egressMode`/`egressReason`/`routeCategory`; discovery policy and reason are recorded in sync result, audit and SystemLog meta.
- [x] P5.2 Route provider model discovery through gateway where supported; for unsupported listing endpoints, record a policy reason and test coverage. — custom providers with `AiGatewayRoute` mapping route listing through active gateway; providers without listing API/gateway mapping record documented direct reason; integration test verifies gateway discovery URL and policy.
- [x] P5.3 Add auth strategies for provider credentials, gateway auth, BYOK and no-key local endpoints; stop sending placeholder `Authorization` headers where a gateway or native model must not receive them. — `ProviderStrategy.authHeaders` hook + `providerAuthHeaders`; no-key OpenAI-compatible calls omit Authorization; gateway adapter owns gateway auth; tests cover no-key and BYOK strategy headers.
- [x] P5.4 Support a native Cloudflare/Workers AI provider protocol path without bending the OpenAI chat adapter; verify mocked contract and live post-deploy check. — added `cloudflare-workers-ai` wire protocol, static preset, `cloudflare-workers-ai.ts` `/ai/run/{model}` adapter, native-direct egress policy; mocked adapter and runtime integration tests pass; live post-deploy check remains P6.4.
- [x] P5.5 Add centralized external URL validation for admin-configured provider, discovery and pricing URLs: HTTPS only, block loopback/private/link-local/metadata targets, resolve DNS safely, limit redirects. — `url-safety.ts` blocks metadata/private hosts, validates DNS (with reserved test-domain handling), validates admin URL writes, and `safeFetch` enforces bounded validated redirects (GET only; POST redirects blocked); tests cover DNS/private/redirect cases.
- [x] P5.6 Add error taxonomy (`config`, `auth`, `rate_limit`, `upstream`, `network`, `timeout`, `cancelled`) and use it for readiness, retries, UI messages and ledger rows. — `error-taxonomy.ts` classifies thrown errors/text; runtime ledger meta records category/retryability/status; discovery retry uses retryable category; connection-test failure exposes `errorCategory`; usage UI shows category.
- [x] P5.7 Extend `AiUsageLog`/metadata with active gateway id, resolved route category, upstream request id when returned, and latency breakdown; keep secrets redacted. — runtime meta adds egressMode/reason/routeCategory/gatewayId/upstreamRequestId/upstreamStatus/upstreamLatencyMs/latencyMs/errorCategory; adapters capture `cf-ray`/request-id headers; admin usage API/UI exposes safe fields.
- [x] P5.8 Add bounded retry policy for transient discovery and safe request failures; document why completion retries are limited by idempotency; preserve user cancellation. — `withBoundedRetry` (1 retry) applied to discovery GETs for retryable categories; completion retry policy documented as parameter-only because billed/non-idempotent; cancellation remains explicit.
- [x] P5.9 Add a single startup/admin configuration diagnostic that reports missing gateway URL, missing gateway token, invalid provider URL and unreadable credential. — `diagnostics.ts` + `GET /api/admin/ai/diagnostics` reports gateway/provider/credential/URL/model issues with safe codes; integration and flow tests pass.

Acceptance gate:

- No provider egress path bypasses the declared egress policy.
- Admin cannot point the server at private/internal URLs.
- UI/ledger error text never includes gateway base URL, API key or raw provider response body.
- Usage rows correlate to Cloudflare Gateway logs by gateway id and request identity where available.

## Phase 6 — Verification, migration and removal

- [x] P6.1 Write migration scripts for Phases 2–4 with preflight counts, backfill verification and rollback SQL. — `scripts/ai-upgrade-migration.ts` (`preflight`/`verify` sanitized counts and invariants), `scripts/ai-upgrade-rehearsal.ts` (isolated-schema replay and rollback), `scripts/ai-gateway-upgrade-rollback.sql`; npm scripts `db:ai-upgrade:preflight|verify|rehearse`.
- [ ] P6.2 Run migration on database copy/staging before production; snapshot affected Settings and tables. — local rehearsal passes (5 migrations backfilled and rollback restores legacy state) and live DB preflight/verify report 0 issues; a separate staging/database-copy run with a real pre-upgrade snapshot is still required before production migration.
- [x] P6.3 Run required local checks: `bunx tsc --noEmit`, `bun run lint`, targeted `bun test`, `bun run test:integration`, admin AI provider flow, build, `bun run verify:security`, `bun run verify:compat`. — all passed 2026-12-24: tsc clean; lint clean; components 559 pass; integration 65 pass across 14 files; admin flows 14 pass (ai-providers 10, model-dashboard 4); standalone production build passed; security 0 new advisories; compat passed.
- [ ] P6.4 Run live post-deploy check through the real admin test and one real completion; verify Cloudflare gateway logs and app usage row. — local live `testAiConnection("custom_minimax")` passed (HTTP 200, `MiniMax-M2.5`, `OK`); post-deploy admin test, gateway log correlation and usage row require deployment and human verification.
- [x] P6.5 Update L1/L2/L3 docs and source-of-truth docs: `ARCHITECTURE.md`, `docs/AI-ASSISTANTS.md`, `DEPLOYMENT.md`, `.env.example` placeholders/warnings and relevant module `CLAUDE.md` files. — updated Phase 4/5/6 code maps, gateway/egress/catalog sections, migration verification commands, encryption/env notes and scripts/CLAUDE.md.
- [ ] P6.6 Remove temporary compatibility code and this temporary tracker; record final status in `docs/REMAINING-TASKS.md` if any residual task remains. — legacy `gatewayProviderPath` column and `secret-box` plaintext passthrough remain per the one-release compatibility rule; residual items recorded in `docs/REMAINING-TASKS.md`; temporary tracker stays until P6.2/P6.4/P6.6 complete.

Acceptance gate:

- All required verification passes locally with prerequisites present.
- Post-deploy live completion succeeds through the corrected gateway route.
- Permanent documentation matches code and no temporary tracker remains.

## Traceability matrix

| Audit finding | Phase |
| --- | --- |
| Generic gateway contract reads Cloudflare token env | P1.3 |
| Runtime hardcodes Cloudflare setup text | P1.4 |
| Provider records store `gatewayProviderPath` | P2.1–P2.7 |
| JSON provider config loses concurrent writes | P3.1, P3.3 |
| Duplicate credential storage and legacy plaintext | P3.2, P3.5, P3.6 |
| Model data split across presets/cache/catalogue/code | P4.1–P4.4 |
| Vendor branches inside wire adapters/discovery | P4.5 |
| Discovery bypasses gateway | P5.1, P5.2 |
| Gateway contract cannot express native models/BYOK/auth modes | P2.6, P5.3, P5.4 |
| Adapter/runtime type cycle | P1.1, P1.2 |
| SSRF risk in admin-configured URLs | P5.5 |
| Error URL/body leakage and missing gateway ledger fields | P1.7, P5.6, P5.7 |
| Duplicate mutation orchestration across routes/tools | P1.6, P3.7 |
| Missing boundary lint/tests/L2 map | P1.8, P1.9, P6.3 |

## Risk and rollback notes

- Phase 2 and Phase 3 require database migrations; apply only with backup, preflight counts and rollback SQL.
- Keep legacy fields readable during one release; do not drop columns before production verification.
- Never print, commit or log provider keys or gateway tokens during migration.
- If a gateway provider does not support model listing, keep an explicit direct discovery policy rather than forcing a broken gateway route.
- Rollback order: restore prior schema/fields and config reads before reverting runtime code; verify a real provider call after rollback.

## Progress log

| Date | Phase | Status | Evidence |
| --- | --- | --- | --- |
| 2026-12-23 | Plan | created | Audit completed; no code fixes applied |
| 2026-12-23 | Phase 0 | local complete | Custom provider `custom_minimax` selected; live `testAiConnection` HTTP 200 (`MiniMax-M2.5`, `OK`); local `.env` gateway URL set; Vercel env CLI update blocked by invalid token |
| 2026-12-23 | Phase 1 | complete locally | Contracts/gateway/provider boundaries hardened; centralized provider config service; error redaction; URL safety; boundary lint; L2/L3 docs; 43 AI tests pass |
| 2026-12-23 | Phase 2 | nearly complete | Migration applied and route backfilled; runtime uses `AiGatewayRoute`; legacy provider path removed from presets/UI; Gateway routes panel/API added; registry composition via `builtins.ts`; legacy DB column remains empty-only compatibility |
| 2026-12-23 | Phase 3 | complete except compatibility cleanup | Migrations `20261224000000_ai_provider_config_tables` and `20261224000010_ai_provider_selection` applied and verified (`custom_minimax`, `enc:v1:`, keyVersion 1, selection backfilled); advisory-lock transaction covers all config/custom/credential writes; `aiModelsCache` mirror removed; unreadable credentials fail closed; 36 integration/phase0 tests and 10 admin flow tests pass; live `testAiConnection` HTTP 200 `MiniMax-M2.5` `OK` through gateway. P3.6 legacy plaintext fallback kept for one-release compatibility window. |
| 2026-12-24 | Phase 4 | complete | Migrations `20261224000020_backfill_model_catalog` and `20261224000030_catalog_selected_models` applied; canonical `model-catalog.ts` wired into provider sync, Settings, assistants, credit pricing, runtime availability and `/api/admin/ai/models` dashboard; tests: catalog integration 6/6, parity/phase0 pass, model dashboard flow 4/4, admin providers flow 10/10; live `custom_minimax` HTTP 200 `MiniMax-M2.5` `OK`; full provider discovery egress direct pending Phase 5 |
| 2026-12-24 | Phase 5 | complete locally | Explicit egress policy + gateway discovery routing; auth strategy/no-key headers + BYOK hook; native Cloudflare Workers AI adapter/preset; DNS + redirect-safe `safeFetch`; error taxonomy + bounded discovery retry; ledger egress/upstream/error observability; admin diagnostics API. Verification: tsc clean, eslint clean, targeted tests 40/40 (egress 8, upgrade, parity, custom runtime 9, catalog 8), admin flows 14/14 (AI providers 10, model dashboard 4), live `custom_minimax` probe HTTP 200 `MiniMax-M2.5` `OK` via gateway; live Workers AI/post-deploy check remains P6.4. |
| 2026-12-24 | Phase 4/5 | complete | MiniMax metadata moved to M2.5; provider strategy hooks extracted (`strategies.ts`); canonical model catalog complete; Phase 5 egress/security/observability complete locally; Phase 6 verification/cleanup remains |
| 2026-12-24 | Phase 6 | partial | Added preflight/verify/rehearsal scripts and rollback SQL; isolated-schema rehearsal (5 migrations + rollback) and live preflight/verify (0 issues) pass; required local checks pass: tsc, lint, components 559, integration 65/14 files, admin flows 14, build, security, compat; docs/env updated. Remaining: staging/copy run with real snapshot (P6.2), post-deploy live check + gateway/usage correlation (P6.4), compatibility cleanup and tracker removal after production verification (P6.6). |
