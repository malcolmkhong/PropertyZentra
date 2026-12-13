"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";

/** Clear the Better Auth session without navigating, then push home on the current origin. */
export function useSignOutToHome() {
  const router = useRouter();
  return useCallback(() => {
    void authClient.signOut().then(() => {
      router.push("/");
      router.refresh();
    });
  }, [router]);
}
