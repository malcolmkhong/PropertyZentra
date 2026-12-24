/**
 * [INPUT]: depends on client-safe provider types from @/lib/ai/providers and protocol types from ./protocol
 * [OUTPUT]: exports AiRuntimeMode and AiRuntimeConfig
 * [POS]: neutral runtime configuration contract consumed by runtime-config and wire adapters without creating a runtime cycle
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { AiFlavor, AiModelsCache, AiProviderPreset } from "@/lib/ai/providers";

export type AiRuntimeMode = "auto" | "gateway" | "dev-direct";

export type AiRuntimeConfig = {
  preset: AiProviderPreset;
  flavor: AiFlavor;
  apiKey: string;
  baseUrl: string | null;
  model: string;
  network: boolean;
  modelsCache: AiModelsCache;
  ready: boolean;
  missing: string[];
  runtimeMode: AiRuntimeMode;
  /** resolved gateway id when running through a gateway */
  gatewayId?: string;
  /** effective chat path (gateway or provider) */
  chatPath?: string;
  /** gateway/protocol headers merged by the adapter */
  headers?: Record<string, string>;
  /** explicit resolved egress policy for this call */
  egressMode?: "gateway" | "direct";
  egressReason?: string;
  routeCategory?: "gateway" | "native_direct" | "direct";
};
