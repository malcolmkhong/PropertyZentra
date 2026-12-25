# src/app/api/admin/data/memory/sharing-rules/
> L2 | Parent: ../CLAUDE.md

Admin agency memory sharing-rules endpoint. `route.ts` requires `requireAdminFresh()`; `GET` lists agencies with memberships and approved agents without an agency membership, returning no fact values. `PATCH` supports `setAgencySharing`, `setMemberPermission` and `assignMember`, validates inputs, writes a `memory_sharing_rule_update` admin audit row with optional reason, and returns 400/404 for unknown rules or members.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
