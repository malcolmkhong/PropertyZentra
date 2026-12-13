/**
 * [INPUT]: depends on better-auth/react client factory and public app URL
 * [OUTPUT]: exports authClient for sign-in, sign-out, session reads and profile updates
 * [POS]: browser-side auth boundary; all client components read Better Auth through this module
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { createAuthClient } from "better-auth/react";

const baseURL = process.env.NEXT_PUBLIC_APP_URL?.trim() || undefined;

export const authClient = createAuthClient(baseURL ? { baseURL } : undefined);
