# src/lib/ai/gateway/
> L2 | Parent: ../../../../.claude/CLAUDE.md

Gateway abstraction for AI completion routing. Provider adapters receive only `baseUrl`, `chatPath` and merged `headers`; gateway adapters own their env keys, auth headers and setup diagnostics.

- `builtins.ts`: gateway composition root; registers the built-in Cloudflare adapter without coupling `registry.ts` to concrete adapters.
- `types.ts`: compatibility re-exports of the neutral `GatewayAdapter` contract and route types from `src/lib/ai/contracts/gateway`.
- `cloudflare.ts`: Cloudflare AI Gateway adapter; owns `CLOUDFLARE_AI_GATEWAY_BASE_URL`, `CLOUDFLARE_AI_GATEWAY_TOKEN`, Cloudflare URL/path normalization and `cf-aig-authorization`.
- `registry.ts`: adapter map (`getGatewayAdapter`, `registerGateway`), active gateway selector (`AI_GATEWAY_ID`, default `cloudflare`), readiness check, setup diagnostics and route resolver.
- `index.ts`: imports `builtins.ts`, then re-exports the gateway contract, registry, Cloudflare adapter and diagnostics for runtime and tests.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
