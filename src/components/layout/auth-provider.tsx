"use client";

/**
 * [INPUT]: depends on the Better Auth session provider
 * [OUTPUT]: renders the app with one session source for every client component
 * [POS]: the only place the session context enters the React tree
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { SessionProvider } from "@/lib/auth/client/use-session";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  return <SessionProvider>{children}</SessionProvider>;
}
