"use client";

/**
 * [INPUT]: depends on the shared UI Button, Next Link, and the summary API of one chat session
 * [OUTPUT]: exports the ContextPanel component (rolling summary, included-as-context note, Manage memory link and the context the user gave)
 * [POS]: compact context entry of the chat dock's history panel; reads the summary API, never calls a provider
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown, RefreshCw, ScrollText } from "lucide-react";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/core/utils";

/** The summary payload of GET/POST /api/ai/chat/sessions/[id]/summary. */
export type ChatSummaryPayload = {
  id: string | null;
  summary: string;
  facts: string[];
  fromMessageId: string | null;
  toMessageId: string | null;
  messageCount: number;
};

/**
 * The panel's own labels. The shared chat strings file is not touched by this feature, so the
 * three dock languages are kept here, beside the panel that uses them.
 */
const LABELS: Record<ChatLanguage, { title: string; empty: string; facts: string; refresh: string; loading: string; included: string; manage: string }> = {
  en: { title: "Context & summary", empty: "No summary yet — open a chat or send a message.", facts: "Context you gave", refresh: "Refresh", loading: "Loading…", included: "Included as context in new replies", manage: "Manage memory" },
  zh: { title: "背景与摘要", empty: "暂无摘要——打开一段对话或发送一条消息。", facts: "你提供的背景", refresh: "刷新", loading: "加载中…", included: "将作为新回复的上下文", manage: "管理记忆" },
  ms: { title: "Konteks & ringkasan", empty: "Tiada ringkasan lagi — buka perbualan atau hantar mesej.", facts: "Konteks yang anda beri", refresh: "Muat semula", loading: "Memuatkan…", included: "Disertakan sebagai konteks dalam balasan baharu", manage: "Urus memori" },
};

async function readSummary(sessionId: string): Promise<ChatSummaryPayload> {
  const response = await fetch(`/api/ai/chat/sessions/${encodeURIComponent(sessionId)}/summary`, { cache: "no-store" });
  if (!response.ok) throw new Error("Failed to load chat summary");
  return (await response.json()) as ChatSummaryPayload;
}

async function buildSummary(sessionId: string): Promise<ChatSummaryPayload> {
  const response = await fetch(`/api/ai/chat/sessions/${encodeURIComponent(sessionId)}/summary`, { method: "POST" });
  if (!response.ok) throw new Error("Failed to build chat summary");
  return (await response.json()) as ChatSummaryPayload;
}

/**
 * The rolling digest of one chat, opened under the dock header. It shows the summary and the
 * context the user spelled out, and can rebuild the digest from the recent messages.
 */
export function ContextPanel({ sessionId, language }: { sessionId: string | null; language: ChatLanguage }) {
  const t = LABELS[language] ?? LABELS.en;
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<ChatSummaryPayload | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!sessionId) return;
    setBusy(true);
    try {
      setData(await readSummary(sessionId));
    } catch {
      setData(null);
    } finally {
      setBusy(false);
    }
  }, [sessionId]);

  // A different chat means a different digest: drop the old one and stay closed.
  useEffect(() => {
    setData(null);
    setOpen(false);
  }, [sessionId]);

  const refresh = async () => {
    if (!sessionId) return;
    setBusy(true);
    try {
      setData(await buildSummary(sessionId));
    } catch {
      // Keep the last readable digest; a failed rebuild must not clear what the user can read.
    } finally {
      setBusy(false);
    }
  };

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && sessionId && !data) void load();
  };

  return (
    <div className="shrink-0 border-b border-border/60 bg-background/60">
      <button
        type="button"
        onClick={toggle}
        disabled={!sessionId}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60 max-sm:min-h-11"
      >
        <ScrollText className="size-3.5 shrink-0" aria-hidden />
        <span className="flex-1 truncate">{t.title}</span>
        <ChevronDown className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="max-h-48 space-y-2 overflow-y-auto px-2 pb-2 text-xs scrollbar-thin">
          {busy && !data && <p className="text-muted-foreground">{t.loading}</p>}
          {!busy && !data && <p className="text-muted-foreground">{t.empty}</p>}
          {data && (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{t.title}</span>
                <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[11px]" onClick={() => void refresh()} disabled={busy}>
                  <RefreshCw className={cn("size-3", busy && "animate-spin")} aria-hidden /> {t.refresh}
                </Button>
              </div>
              {data.summary
                ? <p className="whitespace-pre-wrap break-words text-muted-foreground">{data.summary}</p>
                : <p className="text-muted-foreground">{t.empty}</p>}
              {data.facts.length > 0 && (
                <div>
                  <p className="font-medium">{t.facts}</p>
                  <ul className="mt-1 space-y-0.5">
                    {data.facts.map((fact) => (
                      <li key={fact} className="break-words text-muted-foreground before:mr-1.5 before:text-bronze before:content-['•']">{fact}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
          {(data?.summary || (data?.facts.length ?? 0) > 0) && (
            <p className="text-[11px] text-muted-foreground/80">{t.included}</p>
          )}
          <Link
            href="/account/home-search"
            className="inline-flex text-[11px] font-semibold text-bronze-dark underline underline-offset-2 hover:text-bronze dark:text-[#d4af6a]"
          >
            {t.manage}
          </Link>
        </div>
      )}
    </div>
  );
}
