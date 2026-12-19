# src/lib/ai/providers/
> L2 | Parent: ../../../../.claude/CLAUDE.md

Client-safe provider metadata and server-only custom provider persistence/credential encryption. Import client-safe symbols through `@/lib/ai/providers`; server modules import `custom` and `secret-box` directly.

- `presets.ts`: static provider presets, dynamic `custom_<providerKey>` id helpers, `customProviderPresetFrom`, flavor resolution and preset registry lookup.
- `models.ts`: model metadata helpers, capability detection, text-model filter and `provider:model` ref formatting.
- `pricing.ts`: USD token pricing normalization and cost estimation.
- `credit-pricing.ts`: model tier derivation and platform credit price helpers.
- `index.ts`: public client-safe barrel for presets, models, pricing and credit pricing.
- `secret-box.ts`: server-only AES-256-GCM box for provider credentials using `PROVIDER_KEY_ENCRYPTION_SECRET`, prefix `enc:v1:`, legacy plaintext passthrough, masking and a cached derived key per secret (scrypt runs once per process secret, not every AI step).
- `custom.ts`: server-only `AiCustomProvider` CRUD records, validation, preset conversion, encrypted key storage/decryption and sanitized views.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
