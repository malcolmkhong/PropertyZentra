"use client";

/**
 * [INPUT]: depends on chat session summaries, the date/credit formatters, the context panel four tabs and latest reply context metadata
 * [OUTPUT]: exports the HistoryPanel component (this assistant's past chats + the context entry)
 * [POS]: the dropdown under the dock header; it lists the chats of one assistant and carries the controlled context entry (summary/memory) of the open chat
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { MessageSquare } from "lucide-react";
import type { ChatLanguage, ChatStrings } from "@/lib/chat/chat-i18n";
import { cn } from "@/lib/core/utils";
import type { ChatSessionSummary } from "./chat-types";
import type { ChatContextMeta } from "@/lib/ai/chat-context";
import { formatCredits } from "@/lib/core/format";
import { formatRelative } from "./dock-format";
import { ContextPanel, type ContextTab } from "./context-panel";

/** The context entry sits on top of the chat list: rolling summary and the context the user gave. */
export function HistoryPanel({ sessions, activeId, onOpen, language, t, contextOpen, onContextOpenChange, contextTab, onContextTabChange, onMemoryChanged, latestContext }: {
  sessions: ChatSessionSummary[];
  activeId: string | null;
  onOpen: (sessionId: string) => void;
  language: ChatLanguage;
  t: ChatStrings;
  contextOpen?: boolean;
  onContextOpenChange?: (open: boolean) => void;
  contextTab?: ContextTab;
  onContextTabChange?: (tab: ContextTab) => void;
  onMemoryChanged?: () => void;
  latestContext?: ChatContextMeta | null;
}) {
  return (
    <div className="flex max-h-[min(26rem,calc(100%-14rem))] min-h-0 shrink flex-col overflow-y-auto border-b bg-background/70 scrollbar-thin">
      <ContextPanel
        sessionId={activeId}
        language={language}
        open={contextOpen}
        onOpenChange={onContextOpenChange}
        tab={contextTab}
        onTabChange={onContextTabChange}
        onMemoryChanged={onMemoryChanged}
        latestContext={latestContext}
      />
      <nav aria-label={t.history} className="flex shrink-0 flex-col gap-0.5 p-2">
        {sessions.length === 0 && <p className="px-2 py-2 text-xs text-muted-foreground">{t.noHistory}</p>}
        {sessions.map((session) => (
          <button
            key={session.id}
            type="button"
            aria-current={session.id === activeId ? "true" : undefined}
            onClick={() => onOpen(session.id)}
            className={cn(
              "flex w-full shrink-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-muted max-sm:min-h-11",
              session.id === activeId && "bg-bronze-50 font-medium text-bronze-dark hover:bg-bronze-50",
            )}
          >
            <MessageSquare className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{session.title}</span>
            <span className="shrink-0 text-[11px] font-normal tabular-nums text-muted-foreground">
              {formatRelative(session.lastMessageAt, language)}
              {session.creditsSen ? ` · ${formatCredits(session.creditsSen)}` : ""}
            </span>
          </button>
        ))}
      </nav>
    </div>
  );
}
