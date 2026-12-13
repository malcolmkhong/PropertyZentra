import { GlobalRegistrator } from "@happy-dom/global-registrator";

// DOM environment for component tests: real events, real form submission.
// Node's fetch and AbortSignal are kept aside because happy-dom replaces both
// with browser-like implementations that cannot talk to a local server.
const nodeFetch = globalThis.fetch.bind(globalThis);
const nodeAbortSignal = globalThis.AbortSignal;

GlobalRegistrator.register({ url: "http://localhost:3000" });

(globalThis as { __nodeFetch?: typeof fetch }).__nodeFetch = nodeFetch;
(globalThis as { __nodeAbortSignal?: typeof AbortSignal }).__nodeAbortSignal = nodeAbortSignal;

if (typeof globalThis.requestAnimationFrame !== "function") {
  globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => setTimeout(() => cb(Date.now()), 0) as unknown as number) as typeof requestAnimationFrame;
  globalThis.cancelAnimationFrame = ((id: number) => clearTimeout(id) as unknown as number) as typeof cancelAnimationFrame;
}
if (typeof globalThis.IS_REACT_ACT_ENVIRONMENT === "undefined") {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
}
