# src/lib/analytics/
> L2 | Parent: .claude/CLAUDE.md

Consent-gated PostHog analytics and Vercel Speed Insights event policy shared by browser and server. Nothing in this folder may be imported by a module that bypasses the consent policy.

- `client.ts`: browser gateway; lazy-loads `posthog-js` only after consent, opts in, identifies with the internal user id only, resets on withdrawal/logout, captures manual pageviews and allowlisted events, and exposes `hasWebAnalyticsConsent()` for other consent-gated browser measurement. Direct `posthog-js` imports elsewhere are forbidden.
- `observability.ts`: server gateway over `posthog-node`; captures metadata-only `$ai_generation` / `$ai_span` events for signed-in users with `AI_PRODUCT_ANALYSIS`, adds content only with `AI_CONTENT_DIAGNOSTICS` and never for admin roles, and emits consent-gated `credits_purchased` conversion events without blocking payment fulfilment.
- `policy.ts`: pure consent gates (`canCaptureAiMetadata`, `canCaptureAiContent`, `shouldRecordReplay`); fail closed on missing user id or consent.
- `paths.ts`: public/private route policy; excludes admin, account, agent, auth, API and payment routes from pageviews and replay.
- `events.ts`: client/server event-name allowlist and primitive property allowlist; free text and contact fields never pass.
- `redact.ts`: secret/token redaction, content size caps, URL query/hash stripping and PostHog property sanitization.
- `speed-insights.ts`: pure Vercel Speed Insights event gate; returns null without `WEB_ANALYTICS`, normalizes URLs to public paths and strips query/hash; consumed by the root consent bridge.
- `browser.ts` (in `src/features/consent/`): first-party anonymous consent cookie store consumed by the client gateway and banner.

All analytics calls are fire-and-forget; PostHog or Speed Insights failure must never affect UI, AI calls, payment webhooks or API responses. Env: `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` empty disables PostHog; host defaults to US. Vercel Speed Insights has no env token and stays off until `WEB_ANALYTICS` consent.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
