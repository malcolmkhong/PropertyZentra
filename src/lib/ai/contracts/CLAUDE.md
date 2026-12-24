# src/lib/ai/contracts/
> L2 | Parent: ../../../../.claude/CLAUDE.md

Neutral AI contracts below the gateway, provider and wire-adapter layers. No runtime orchestration code lives here.

- `protocol.ts`: `AiWireProtocol` (`openai`, `anthropic`, `cloudflare-workers-ai`), `GatewayFlavor`, `AiCompletionUsage`; no imports.
- `gateway.ts`: `GatewayAdapter` port with adapter-owned setup diagnostics, `GatewayRoute`, `GatewayResolveInput`; depends on `protocol.ts` only.
- `runtime.ts`: `AiRuntimeMode`, `AiRuntimeConfig` with explicit egress mode/reason/route category; type-only provider imports keep adapters independent of the runtime module.
- `index.ts`: public barrel for the contract layer.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
