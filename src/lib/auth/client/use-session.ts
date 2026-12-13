/**
 * [INPUT]: depends on authClient from lib/auth/client and Better Auth session response
 * [OUTPUT]: exports useSession with the old next-auth/react shape used by UI components
 * [POS]: compatibility adapter that keeps client callers stable during the Better Auth cutover
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { authClient } from "@/lib/auth/client";

type BetterUser = {
  id?: string;
  name?: string;
  email?: string;
  image?: string;
  role?: string;
};

/** Keeps the `data.user` and `status` contract that existing UI already understands. */
export function useSession() {
  const session = authClient.useSession();
  const user = session.data?.user as BetterUser | undefined;
  return {
    ...session,
    data: user ? { user: { ...user, role: (user.role ?? "USER") as "USER" | "AGENT" | "ADMIN" } } : null,
    status: session.isPending ? "loading" : user ? "authenticated" : "unauthenticated",
  } as const;
}
