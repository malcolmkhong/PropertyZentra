"use client";

/** What the dock's inner parts (replies, usage lines, confirmation cards, GenUI blocks) share, so it is not passed through every layer. */
import { createContext, useContext } from "react";
import type { ActorRole } from "@/lib/ai/assistants/types";
import type { ChatLanguage, ChatStrings } from "@/lib/chat/chat-i18n";
import type { BlockEventHandlers } from "@/components/genui/use-block-event";
import type { useActionStatuses } from "./action-card/use-action-status";
import type { BlockMap } from "./chat-types";

export type DockContextValue = {
  t: ChatStrings;
  /** the dock's language (GenUI chrome and views) */
  language: ChatLanguage;
  viewerIsAdmin: boolean;
  /** the role this assistant's tools run as: GenUI components are offered per role */
  actorRole: ActorRole;
  /** the signed-in user's name ("Approved by you" when it matches the decider) */
  viewerName: string;
  isDesktop: boolean;
  /** live status and decisions of the confirmation cards */
  actions: ReturnType<typeof useActionStatuses>;
  /** puts text into the message box ("Ask the assistant to revise") */
  prefill: (text: string) => void;
  /** the conversation's GenUI blocks by id, and the ids a later reply updated */
  blocks: BlockMap;
  supersededIds: ReadonlySet<string>;
  /** block actions: keep changed blocks, send a `prompt` message */
  blockHandlers: BlockEventHandlers;
  /** a paying user's daily free messages reset at this time (null: next Malaysia midnight); absent without a daily allowance */
  freeResetsAt?: string | null;
};

const DockContext = createContext<DockContextValue | null>(null);
export const DockProvider = DockContext.Provider;

export function useDock(): DockContextValue {
  const value = useContext(DockContext);
  if (!value) throw new Error("useDock must be used inside DockProvider");
  return value;
}
