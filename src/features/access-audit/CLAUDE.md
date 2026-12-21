# src/features/access-audit/
> L2 | Parent: .claude/CLAUDE.md

Admin access-audit collector. `index.ts` merges `AiMemoryEvent`, `KbChange` and `AUDIT` `SystemLog` rows with actor/action/date/scope filters. Missing or failing optional tables produce generic warnings, never raw database details; secret-like text is redacted in `scrubAuditText()` before rows reach the API or CSV. `collectAccessAuditRows()` accepts an injected client so tests can exercise absent-table behaviour.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
