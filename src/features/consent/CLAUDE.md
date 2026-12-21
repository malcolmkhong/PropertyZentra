# src/features/consent/
> L2 | Parent: .claude/CLAUDE.md

AI consent governance for the five PDPA consent types. `index.ts` defines defaults, reads/writes consent rows and exposes the strict fail-closed `hasActiveConsent()` gate used by chat, memory, analytics telemetry and admin memory detail access. `admin.ts` is the read-only admin query layer with search, consent-type/status filters and offset pagination; it never mutates consent state.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
