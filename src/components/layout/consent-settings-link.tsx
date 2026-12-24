"use client";

/**
 * [INPUT]: depends on useSession and the root AnalyticsConsent window event
 * [OUTPUT]: exports ConsentSettingsLink, a footer control that opens the anonymous consent banner or links signed-in users to account consent
 * [POS]: public footer privacy entry point; gives visitors a way to change or withdraw analytics consent after the first banner
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import Link from "next/link";
import { useSession } from "@/lib/auth/client/use-session";

export function ConsentSettingsLink() {
  const session = useSession();
  const className = "hover:text-white";
  if (session.status === "authenticated") {
    return <Link href="/account/consent" className={className}>Privacy choices</Link>;
  }
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event("pz:open-consent"))}>
      Privacy choices
    </button>
  );
}
