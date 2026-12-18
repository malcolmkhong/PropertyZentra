"use client";

/**
 * [INPUT]: depends on Next dynamic import, pathname, client session state, assistant routing and the persisted dock store
 * [OUTPUT]: exports AiDockLoader, a lightweight root-layout mount that renders the launcher and loads the full dock only when opened
 * [POS]: replaces the static root-level AiDock import so public pages do not download chat, markdown and GenUI chunks until the dock opens
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import dynamic from "next/dynamic";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { Sparkles } from "lucide-react";
import { useSession } from "@/lib/auth/client/use-session";
import { assistantForPath } from "@/lib/ai/assistants/routing";
import { useHydrated } from "@/hooks/use-hydrated";
import { LINKED_CHAT_PARAM, useDockStore } from "./dock-store";

const LazyAiDock = dynamic(() => import("./ai-dock").then((mod) => mod.AiDock), {
  ssr: false,
  loading: () => null,
});

export function AiDockLoader() {
  const pathname = usePathname() ?? "/";
  const { data: session, status } = useSession();
  const role = session?.user?.role;
  const assistant = status === "authenticated" && role ? assistantForPath(pathname, { role }) : null;
  const open = useDockStore((state) => state.open);
  const setOpen = useDockStore((state) => state.setOpen);
  const hydrated = useHydrated();
  const [activated, setActivated] = useState(false);

  if (!hydrated || !assistant) return null;

  const linkedChatRequested = new URLSearchParams(window.location.search).has(LINKED_CHAT_PARAM);
  const mountDock = activated || open || linkedChatRequested;

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => {
            setActivated(true);
            setOpen(true);
          }}
          aria-label="Open AI assistant"
          className="fixed bottom-[calc(1.25rem+var(--dock-bottom-offset,0px))] right-5 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-bronze text-white shadow-lg transition-[transform,bottom] hover:scale-105 hover:bg-bronze-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Sparkles className="h-6 w-6" />
        </button>
      )}
      {mountDock && <LazyAiDock hideLauncher />}
    </>
  );
}
