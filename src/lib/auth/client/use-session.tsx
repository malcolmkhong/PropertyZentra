"use client";

/**
 * [INPUT]: depends on the Better Auth client session and an optional session for tests
 * [OUTPUT]: exports SessionProvider and useSession with one session shape for every component
 * [POS]: browser auth boundary for UI; the app supplies the live session, tests supply their own
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { createContext, useContext, type ReactNode } from "react";
import { authClient } from "@/lib/auth/client";

export type SessionRole = "USER" | "AGENT" | "ADMIN";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: SessionRole;
};

export type SessionState = {
  /** The signed-in user, or null for a visitor. */
  data: { user: SessionUser } | null;
  status: "loading" | "authenticated" | "unauthenticated";
};

type SessionContextValue = SessionState | null;

const SessionContext = createContext<SessionContextValue>(null);

function toState(user: { id?: string; name?: string; email?: string; role?: string } | undefined, pending: boolean): SessionState {
  return {
    data: user
      ? {
          user: {
            id: user.id ?? "",
            name: user.name ?? "",
            email: user.email ?? "",
            role: (user.role ?? "USER") as SessionRole,
          },
        }
      : null,
    status: pending ? "loading" : user ? "authenticated" : "unauthenticated",
  };
}

type ProviderProps = {
  children: ReactNode;
  /** Test-only: a fixed session (a signed-out one included). The app leaves it unset. */
  session?: SessionState;
};

export function SessionProvider({ children, session }: ProviderProps) {
  const live = authClient.useSession();
  const user = live.data?.user as { id?: string; name?: string; email?: string; role?: string } | undefined;
  const liveState = toState(user, live.isPending);
  // an explicit session (even a signed-out one) wins over the live session
  const value = session === undefined ? liveState : session;
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

/** The session every UI component reads: the fixed one when given, otherwise the live one. */
export function useSession(): SessionState & { refetch: () => Promise<void> } {
  const injected = useContext(SessionContext);
  const live = authClient.useSession();
  const user = live.data?.user as { id?: string; name?: string; email?: string; role?: string } | undefined;
  const state = injected ?? toState(user, live.isPending);
  return { ...state, refetch: live.refetch };
}
