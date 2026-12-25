"use client";

/**
 * [INPUT]: depends on the chat summary API, ContextMemoryTab and the shared Button
 * [OUTPUT]: exports ContextPanel and ContextTab; renders Memory, Knowledge, Usage and Summary tabs, delegating memory/knowledge/usage bodies to their tabs
 * [POS]: compact context entry of the chat dock's history panel; owns tab state and summary loading, never calls a provider
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, RefreshCw, ScrollText } from "lucide-react";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/core/utils";
import { ContextMemoryTab } from "./context-memory-tab";
import { ContextKnowledgeTab } from "./context-knowledge-tab";
import { ContextUsageTab } from "./context-usage-tab";
import type { ChatContextMeta } from "@/lib/ai/chat-context";

/** The summary payload of GET/POST /api/ai/chat/sessions/[id]/summary. */
export type ChatSummaryPayload = {
  id: string | null;
  summary: string;
  facts: string[];
  fromMessageId: string | null;
  toMessageId: string | null;
  messageCount: number;
};

export type ContextTab = "memory" | "knowledge" | "usage" | "summary";

const LABELS: Record<ChatLanguage, {
  title: string;
  empty: string;
  facts: string;
  refresh: string;
  loading: string;
  included: string;
  manage: string;
  summaryTab: string;
  memoryTab: string;
  knowledgeTab: string;
  usageTab: string;
  openChat: string;
}> = {
  en: {
    title: "Context & summary",
    empty: "No summary yet — open a chat or send a message.",
    facts: "Context you gave",
    refresh: "Refresh",
    loading: "Loading…",
    included: "Included as context in new replies",
    manage: "Manage memory",
    summaryTab: "Summary",
    memoryTab: "Memory",
    knowledgeTab: "Knowledge",
    usageTab: "Usage",
    openChat: "Open a chat to see its summary.",
  },
  zh: {
    title: "背景与摘要",
    empty: "暂无摘要——打开一段对话或发送一条消息。",
    facts: "你提供的背景",
    refresh: "刷新",
    loading: "加载中…",
    included: "将作为新回复的上下文",
    manage: "管理记忆",
    summaryTab: "摘要",
    memoryTab: "记忆",
    knowledgeTab: "知识库",
    usageTab: "用量",
    openChat: "打开一段对话以查看其摘要。",
  },
  ms: {
    title: "Konteks & ringkasan",
    empty: "Tiada ringkasan lagi — buka perbualan atau hantar mesej.",
    facts: "Konteks yang anda beri",
    refresh: "Muat semula",
    loading: "Memuatkan…",
    included: "Disertakan sebagai konteks dalam balasan baharu",
    manage: "Urus memori",
    summaryTab: "Ringkasan",
    memoryTab: "Memori",
    knowledgeTab: "Pengetahuan",
    usageTab: "Penggunaan",
    openChat: "Buka perbualan untuk melihat ringkasannya.",
  },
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
 * The context of one chat, opened under the dock header. The Summary tab shows the rolling digest
 * and the context the user spelled out; the Memory tab supplies active facts and edit/forget controls.
 */
export function ContextPanel({
  sessionId,
  language,
  open: controlledOpen,
  onOpenChange,
  tab: controlledTab,
  onTabChange,
  onMemoryChanged,
  latestContext,
}: {
  sessionId: string | null;
  language: ChatLanguage;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  tab?: ContextTab;
  onTabChange?: (tab: ContextTab) => void;
  onMemoryChanged?: () => void;
  /** stored context metadata of the newest assistant reply (for the Usage tab) */
  latestContext?: ChatContextMeta | null;
}) {
  const t = LABELS[language] ?? LABELS.en;
  const [innerOpen, setInnerOpen] = useState(false);
  const [innerTab, setInnerTab] = useState<ContextTab>("summary");
  const open = controlledOpen ?? innerOpen;
  const tab = controlledTab ?? innerTab;
  const setOpen = (next: boolean) => {
    if (onOpenChange) onOpenChange(next);
    else setInnerOpen(next);
  };
  const setTab = (next: ContextTab) => {
    if (onTabChange) onTabChange(next);
    else setInnerTab(next);
  };

  const [data, setData] = useState<ChatSummaryPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const loadedSummary = useRef<string | null>(null);

  const loadSummary = useCallback(async () => {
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

  // A different chat means a different digest; the memory tab resets on its own session prop.
  useEffect(() => {
    setData(null);
    loadedSummary.current = null;
    if (controlledOpen === undefined) setInnerOpen(false);
  }, [sessionId, controlledOpen]);

  useEffect(() => {
    if (!open || !sessionId || tab !== "summary" || loadedSummary.current === sessionId) return;
    loadedSummary.current = sessionId;
    void loadSummary();
  }, [open, tab, sessionId, loadSummary]);

  const refreshSummary = async () => {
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
  };

  const selectTab = (next: ContextTab) => {
    setTab(next);
  };

  return (
    <div className="shrink-0 border-b border-border/60 bg-background/60">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:bg-muted max-sm:min-h-11"
      >
        <ScrollText className="size-3.5 shrink-0" aria-hidden />
        <span className="flex-1 truncate">{t.title}</span>
        <ChevronDown className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="max-h-64 space-y-2 overflow-y-auto px-2 pb-2 text-xs scrollbar-thin">
          <div role="tablist" aria-label={t.title} className="flex gap-1 rounded-md border bg-muted/30 p-0.5">
            {(["memory", "knowledge", "usage", "summary"] as const).map((option) => (
              <button
                key={option}
                type="button"
                role="tab"
                aria-selected={tab === option}
                onClick={() => selectTab(option)}
                className={cn(
                  "flex-1 rounded px-1.5 py-1 text-[11px] font-medium transition-colors",
                  tab === option ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option === "memory" ? t.memoryTab : option === "knowledge" ? t.knowledgeTab : option === "usage" ? t.usageTab : t.summaryTab}
              </button>
            ))}
          </div>

          {tab === "summary" && (
            <>
              {busy && !data && <p className="text-muted-foreground">{t.loading}</p>}
              {!busy && !data && <p className="text-muted-foreground">{sessionId ? t.empty : t.openChat}</p>}
              {data && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{t.title}</span>
                    <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[11px]" onClick={() => void refreshSummary()} disabled={busy}>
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
            </>
          )}

          {tab === "memory" && (
            <ContextMemoryTab sessionId={sessionId} language={language} onMemoryChanged={onMemoryChanged} />
          )}

          {tab === "knowledge" && <ContextKnowledgeTab sessionId={sessionId} language={language} />}

          {tab === "usage" && <ContextUsageTab context={latestContext ?? null} language={language} />}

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
