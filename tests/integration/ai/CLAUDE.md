# tests/integration/ai/
> L2 | Parent: ../CLAUDE.md

AI provider/gateway runtime integration tests. They use the real database, custom provider service
and provider config store with a mocked external transport fetch, so no external provider network
call is made. This proves internal runtime integration, not live provider behavior.

- `action-revalidation.integration.test.ts`: stored AI action revalidation against real DB policy — success, tampered args, role mismatch, suspended account, matrix change, assistant off and inactive LPEPH all checked before a write.
- `custom-provider-runtime.integration.test.ts`: custom provider encryption, direct and Cloudflare Gateway execution paths, fail-closed missing gateway, Anthropic protocol and `ai_provider_update` tool persistence.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
