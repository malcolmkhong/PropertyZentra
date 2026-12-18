import { toNextJsHandler } from "better-auth/next-js";
import { betterAuthServer } from "@/lib/auth/better";

/** Canonical Better Auth handler. Dash, OAuth callbacks and session endpoints all live here. */
export const { GET, POST } = toNextJsHandler(betterAuthServer);
