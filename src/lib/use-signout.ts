"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";

/**
 * Origin-safe sign out.
 *
 * NextAuth v4's default server-side redirect sends the browser to its
 * configured site URL (which falls back to http://localhost:3000). That
 * address is unreachable when the app is visited through a gateway/proxy
 * origin, so we clear the session without navigating and then push home
 * with the client router — which always stays on the current origin.
 */
export function useSignOutToHome() {
  const router = useRouter();
  return useCallback(() => {
    void signOut({ redirect: false }).then(() => {
      router.push("/");
      router.refresh();
    });
  }, [router]);
}
