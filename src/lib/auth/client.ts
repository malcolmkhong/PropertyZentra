/**
 * [INPUT]: depends on better-auth/react, @better-auth/infra/client sentinelClient, public app URL, identify URL meta/env
 * [OUTPUT]: exports authClient for sign-in, sign-out, session reads and profile updates with Sentinel fingerprint headers and PoW solving
 * [POS]: browser-side auth boundary; all client components read Better Auth through this module
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields } from "better-auth/client/plugins";
import { sentinelClient } from "@better-auth/infra/client";
import type { betterAuthServer } from "@/lib/auth/better";

const baseURL = process.env.NEXT_PUBLIC_APP_URL?.trim() || undefined;
const DEFAULT_IDENTIFY_URL = "https://kv.better-auth.com/api/v1/projects/6l7hzy5iZXEvEkiwhBewOBOKZ1xaEQ5q";

function resolveIdentifyUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_BETTER_AUTH_IDENTIFY_URL?.trim();
  if (fromEnv) return fromEnv;
  if (typeof document !== "undefined") {
    const fromMeta = document.querySelector('meta[name="better-auth-identify-url"]')?.getAttribute("content")?.trim();
    if (fromMeta) return fromMeta;
  }
  return DEFAULT_IDENTIFY_URL;
}

export const authClient = createAuthClient({
  ...(baseURL ? { baseURL } : {}),
  plugins: [
    inferAdditionalFields<typeof betterAuthServer>(),
    sentinelClient({
      identifyUrl: resolveIdentifyUrl(),
      autoSolveChallenge: true,
    }),
  ],
});
