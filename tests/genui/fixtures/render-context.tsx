/**
 * Providers a block view needs outside the dock, for react-dom/server render tests: the Better Auth
 * session provider (PropertyCard's save button reads the session) and the dock context
 * (ActionCards reads the card statuses and decisions). Nobody is signed in; actions do nothing.
 */
import type { ReactElement } from "react";
import { SessionProvider } from "@/lib/auth/client/use-session";
import { DockProvider, type DockContextValue } from "@/components/chat/dock-context";
import { CHAT_STRINGS, type ChatLanguage } from "@/lib/chat/chat-i18n";
import type { ActorRole } from "@/lib/ai/assistants/types";

export function dockContextStub(lang: ChatLanguage = "en", actorRole: ActorRole = "USER"): DockContextValue {
  return {
    t: CHAT_STRINGS[lang],
    language: lang,
    viewerIsAdmin: actorRole === "ADMIN",
    actorRole,
    viewerName: "Test user",
    isDesktop: true,
    actions: { statuses: {}, busy: new Set<string>(), decide: async () => {}, decideMany: async () => {}, hasPending: false },
    prefill: () => {},
    blocks: {},
    supersededIds: new Set<string>(),
    blockHandlers: { lang, updateBlocks: () => {}, sendPrompt: async () => false },
  };
}

/** `node` inside a signed-out SessionProvider and a stub DockProvider. */
export function withBlockProviders(node: ReactElement, lang: ChatLanguage = "en", actorRole: ActorRole = "USER"): ReactElement {
  return (
    <SessionProvider session={{ data: null, status: "unauthenticated" }}>
      <DockProvider value={dockContextStub(lang, actorRole)}>{node}</DockProvider>
    </SessionProvider>
  );
}
