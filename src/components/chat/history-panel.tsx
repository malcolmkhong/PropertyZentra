"use client";

/** This assistant's past chats, dropped down under the dock header: title, when, and what the chat cost. */
import { MessageSquare } from "lucide-react";
import type { ChatLanguage, ChatStrings } from "@/lib/chat/chat-i18n";
import { cn } from "@/lib/core/utils";
import type { ChatSessionSummary } from "./chat-types";
import { formatCredits } from "@/lib/core/format";
import { formatRelative } from "./dock-format";

export function HistoryPanel({ sessions, activeId, onOpen, language, t }: {
  sessions: ChatSessionSummary[];
  activeId: string | null;
  onOpen: (sessionId: string) => void;
  language: ChatLanguage;
  t: ChatStrings;
}) {
  return (
    <nav aria-label={t.history} className="flex max-h-56 shrink-0 flex-col gap-0.5 overflow-y-auto border-b bg-background/70 p-2 scrollbar-thin">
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
  );
}
