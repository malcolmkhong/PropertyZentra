# src/lib/settings/
> L2 | Parent: .claude/CLAUDE.md

- `settings-validation.ts`: per-key validators and blocked system keys (`aiIncident`, `pipelineStatus`); uses central flag/integer parsers so settings, admin routes and AI tools share one rule. Includes `retentionChatHistoryDays` (1–3650, default 90) for chat archive/local retention and `retentionChatArchiveDays` (1–3650, default 90) for cloud archive expiry.
- `settings-secrets.ts`: secret-key detection, masking and redaction used by the settings API and audit logs.
- `default-settings.ts`: default platform setting rows, including retention cutoffs, `retentionChatHistoryDays` and `retentionChatArchiveDays`.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
