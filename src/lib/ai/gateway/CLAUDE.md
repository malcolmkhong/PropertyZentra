# src/lib/ai/gateway/
> L2 | Parent: ../../../../.claude/CLAUDE.md

Gateway abstraction for AI completion routing. Provider adapters receive only `baseUrl`, `chatPath` and merged `headers`; they never read gateway environment variables or hostnames.

- `types.ts`: `GatewayAdapter` contract (`id`, `label`, `isConfigured`, `resolve`), `GatewayRoute`, `GatewayResolveInput`, and the `gatewayHeaders` auth-header helper; adapters receive provider inputs, never gateway env directly.
- `cloudflare.ts`: Cloudflare AI Gateway adapter; owns Cloudflare base URL normalization, protocol prefixing, `gatewayProviderPath` composition and `cf-aig-authorization`.
- `registry.ts`: adapter registry (`getGatewayAdapter`, `registerGateway`), active gateway selector (`AI_GATEWAY_ID`, default `cloudflare`), readiness check, route resolver.
- `index.ts`: re-exports the gateway contract, registry and built-in adapters for runtime and tests.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
