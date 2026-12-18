"use client";

/**
 * [INPUT]: depends on pathname, client session, assistant routing and AssistantDock
 * [OUTPUT]: AiDock with optional hidden launcher
 * [POS]: chat dock bootstrap; loaded lazily by AiDockLoader instead of the root initial bundle
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

/**
 * The AI dock's single mount (root layout). It picks the assistant of the current page —
 * Console Assistant in /admin, Agent Assistant in /agent, PropertyZentra Assistant everywhere else for
 * signed-in users, none for guests and sign-in pages (`assistantForPath`, DESIGN B3) — and renders
 * that assistant's window as its own instance, so switching portal starts fresh and no messages
 * leak between assistants. The window itself is assistant-dock.tsx; see docs/AI-CHAT-UI.md.
 */
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "@/lib/auth/client/use-session";
import { assistantForPath } from "@/lib/ai/assistants/routing";
import type { AssistantKey } from "@/lib/ai/assistants/types";
import { useHydrated } from "@/hooks/use-hydrated";
import type { Capabilities } from "./chat-types";
import { AssistantDock } from "./assistant-dock";
import { fetchCapabilities } from "./assistant-api";

export function AiDock({ hideLauncher = false }: { hideLauncher?: boolean }) {
  const pathname = usePathname() ?? "/";
  const { data: session, status } = useSession();
  const role = session?.user?.role;
  const assistant = status === "authenticated" && role ? assistantForPath(pathname, { role }) : null;
  // the persisted dock store rehydrates from localStorage — render only after hydration (open flag, geometry)
  const hydrated = useHydrated();

  if (!hydrated || !assistant) return null;
  return <AssistantBootstrap key={`${assistant}:${session?.user?.email ?? ""}`} assistant={assistant} hideLauncher={hideLauncher} />;
}

/** Loads the assistant's capabilities first: the server has the last word on eligibility and on/off. */
function AssistantBootstrap({ assistant, hideLauncher }: { assistant: AssistantKey; hideLauncher: boolean }) {
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetchCapabilities(assistant)
      .then((data) => { if (!cancelled) setCapabilities(data); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [assistant]);
  return capabilities ? <AssistantDock assistant={assistant} initialCapabilities={capabilities} hideLauncher={hideLauncher} /> : null;
}
