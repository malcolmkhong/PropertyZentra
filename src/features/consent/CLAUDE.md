# src/features/consent/
> L2 | Parent: .claude/CLAUDE.md

PDPA consent governance for eight consent types: five AI controls plus `WEB_ANALYTICS`, `SESSION_REPLAY` and `AI_CONTENT_DIAGNOSTICS`. `constants.ts` is the client-safe vocabulary, defaults, policy version and labels; `index.ts` re-exports it and owns DB reads/writes plus the fail-closed `hasActiveConsent()` gate used by chat, memory, analytics telemetry and admin memory detail access. `browser.ts` owns the first-party anonymous consent cookie for the public analytics banner. `admin.ts` is the read-only admin query layer with search, consent-type/status filters and offset pagination; it never mutates consent state.

Dependency rules: `SESSION_REPLAY` requires `WEB_ANALYTICS`; `AI_CONTENT_DIAGNOSTICS` requires `AI_PRODUCT_ANALYSIS`. Missing rows and unset flags evaluate false. New consent types need no schema migration because `AiDataConsent.consentType` is a string. `WEB_ANALYTICS` also covers Vercel Speed Insights on public pages; the root consent bridge mounts Speed Insights only after opt-in and drops events after withdrawal or on private routes.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
