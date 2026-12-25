"use client";

/**
 * [INPUT]: depends on GET /api/ai/chat/sessions/[id]/knowledge response, shared Badge/Button and ChatLanguage
 * [OUTPUT]: exports ContextKnowledgeTab; renders role-visible approved documents, latest reply citations and knowledge-unavailable state
 * [POS]: knowledge tab body inside ContextPanel; reads server-filtered metadata only, never chunk text
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { useCallback, useEffect, useState } from "react";
import { BookOpen, ExternalLink, RefreshCw } from "lucide-react";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import type { ChatKnowledgeMeta } from "@/lib/ai/chat-context";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/core/utils";

type KnowledgeDocument = {
  id: string;
  title: string;
  scope: string;
  version: number;
  accessLevel: string;
  language: string;
  sourcePath: string | null;
  sourceUrl: string | null;
  date: string | null;
};

type Payload = {
  available: boolean;
  documents: KnowledgeDocument[];
  lastReply: ChatKnowledgeMeta | null;
};

const LABELS: Record<ChatLanguage, {
  title: string;
  openChat: string;
  loading: string;
  error: string;
  unavailable: string;
  lastReply: string;
  available: string;
  empty: string;
  refresh: string;
  source: string;
}> = {
  en: {
    title: "Knowledge",
    openChat: "Open a chat to see its knowledge sources.",
    loading: "Loading knowledge…",
    error: "Could not load knowledge for this chat.",
    unavailable: "Knowledge temporarily unavailable",
    lastReply: "Sources in the last answer",
    available: "Available for this assistant",
    empty: "No approved knowledge documents for this assistant yet.",
    refresh: "Refresh",
    source: "Source",
  },
  zh: {
    title: "知识库",
    openChat: "打开一段对话以查看其知识来源。",
    loading: "正在加载知识库…",
    error: "无法加载此对话的知识库。",
    unavailable: "知识库暂时不可用",
    lastReply: "上一个回答的来源",
    available: "此助手可用",
    empty: "此助手暂无已批准的知识文档。",
    refresh: "刷新",
    source: "来源",
  },
  ms: {
    title: "Pengetahuan",
    openChat: "Buka perbualan untuk melihat sumber pengetahuannya.",
    loading: "Memuatkan pengetahuan…",
    error: "Tidak dapat memuatkan pengetahuan perbualan ini.",
    unavailable: "Pengetahuan tidak tersedia sementara",
    lastReply: "Sumber dalam jawapan terakhir",
    available: "Tersedia untuk pembantu ini",
    empty: "Tiada dokumen pengetahuan diluluskan untuk pembantu ini lagi.",
    refresh: "Muat semula",
    source: "Sumber",
  },
};

function dateLabel(value: string | null | undefined): string {
  return value ? value.slice(0, 10) : "";
}

/** Active guidance visible to the open chat's assistant and citations used by the latest answer. */
export function ContextKnowledgeTab({ sessionId, language }: { sessionId: string | null; language: ChatLanguage }) {
  const t = LABELS[language] ?? LABELS.en;
  const [data, setData] = useState<Payload | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!sessionId) {
      setData(null);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/ai/chat/sessions/${encodeURIComponent(sessionId)}/knowledge`, { cache: "no-store" });
      if (!response.ok) throw new Error(t.error);
      setData((await response.json()) as Payload);
    } catch {
      setError(t.error);
    } finally {
      setBusy(false);
    }
  }, [sessionId, t.error]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!sessionId) return <p className="text-muted-foreground">{t.openChat}</p>;
  if (busy && !data) return <p className="text-muted-foreground">{t.loading}</p>;
  if (error) return <p className="text-destructive">{error}</p>;
  if (!data) return null;

  const unavailable = !data.available || data.lastReply?.unavailable === true;
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">{t.title}</span>
        <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[11px]" onClick={() => void load()} disabled={busy}>
          <RefreshCw className={cn("size-3", busy && "animate-spin")} aria-hidden /> {t.refresh}
        </Button>
      </div>
      {unavailable && (
        <p role="status" className="rounded-md border border-amber-300/60 bg-amber-50/50 px-2 py-1.5 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-200">
          {t.unavailable}
        </p>
      )}
      {data.lastReply && data.lastReply.sources.length > 0 && (
        <div>
          <p className="font-medium">{t.lastReply}</p>
          <ul className="mt-1 space-y-1">
            {data.lastReply.sources.map((source) => (
              <li key={`${source.sourceNumber}-${source.title}`} className="rounded-md border bg-background/60 px-2 py-1.5">
                <p className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="font-medium">[S{source.sourceNumber}] {source.title}</span>
                  <span className="text-muted-foreground">v{source.version}</span>
                  {source.date && <time dateTime={source.date} className="text-[10px] text-muted-foreground">{dateLabel(source.date)}</time>}
                  {source.scope && <Badge variant="outline" className="h-4 px-1.5 text-[10px]">{source.scope}</Badge>}
                  {source.sourceUrl && (
                    <a href={source.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-bronze-dark underline" aria-label={t.source}>
                      <ExternalLink className="size-3" aria-hidden />
                    </a>
                  )}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <p className="font-medium">{t.available}</p>
        {data.documents.length === 0
          ? <p className="mt-1 text-muted-foreground">{t.empty}</p>
          : (
            <ul className="mt-1 space-y-1">
              {data.documents.map((doc) => (
                <li key={doc.id} className="flex items-start gap-1.5 rounded-md border bg-background/60 px-2 py-1.5 text-xs">
                  <BookOpen className="mt-0.5 size-3 shrink-0 text-bronze-dark" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-medium">{doc.title}</span>
                    <span className="mt-0.5 block text-[10px] text-muted-foreground">
                      v{doc.version}{doc.date ? ` · ${dateLabel(doc.date)}` : ""} · {doc.scope}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
      </div>
    </>
  );
}
