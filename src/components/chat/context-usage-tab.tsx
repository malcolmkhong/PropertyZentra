"use client";

/**
 * [INPUT]: depends on ChatContextMeta from reply meta and shared token formatter
 * [OUTPUT]: exports ContextUsageTab; renders stored context token split and retrieval failure states
 * [POS]: usage tab body inside ContextPanel; reads reply metadata passed by the dock, never recalculates provider usage
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import type { ChatContextMeta } from "@/lib/ai/chat-context";
import { formatTokenCount } from "@/lib/core/format";

const LABELS: Record<ChatLanguage, {
  empty: string;
  split: string;
  system: string;
  history: string;
  memory: string;
  knowledge: string;
  tools: string;
  cached: string;
  prompt: string;
  summaryUsed: string;
  failures: string;
  noFailures: string;
  memoryUnavailable: string;
  knowledgeUnavailable: string;
  summaryUnavailable: string;
}> = {
  en: {
    empty: "No context usage yet — send a message.",
    split: "Context token split (estimated)",
    system: "System prompt",
    history: "History & summary",
    memory: "Memory",
    knowledge: "Knowledge",
    tools: "Tools",
    cached: "Cached tokens",
    prompt: "Provider prompt tokens",
    summaryUsed: "Rolling summary used",
    failures: "Retrieval status",
    noFailures: "No retrieval failures for this reply",
    memoryUnavailable: "Memory unavailable for this reply",
    knowledgeUnavailable: "Knowledge temporarily unavailable",
    summaryUnavailable: "Chat summary unavailable for this reply",
  },
  zh: {
    empty: "暂无上下文用量——发送一条消息。",
    split: "上下文 token 拆分（估算）",
    system: "系统提示",
    history: "历史与摘要",
    memory: "记忆",
    knowledge: "知识库",
    tools: "工具",
    cached: "缓存 token",
    prompt: "服务商提示 token",
    summaryUsed: "已使用滚动摘要",
    failures: "检索状态",
    noFailures: "此回复没有检索失败",
    memoryUnavailable: "此回复无法使用记忆",
    knowledgeUnavailable: "知识库暂时不可用",
    summaryUnavailable: "此回复无法使用聊天摘要",
  },
  ms: {
    empty: "Tiada penggunaan konteks lagi — hantar mesej.",
    split: "Pecahan token konteks (anggaran)",
    system: "Prompt sistem",
    history: "Sejarah & ringkasan",
    memory: "Memori",
    knowledge: "Pengetahuan",
    tools: "Alatan",
    cached: "Token cache",
    prompt: "Token prompt penyedia",
    summaryUsed: "Ringkasan bergulir digunakan",
    failures: "Status capaian",
    noFailures: "Tiada kegagalan capaian untuk balasan ini",
    memoryUnavailable: "Memori tidak tersedia untuk balasan ini",
    knowledgeUnavailable: "Pengetahuan tidak tersedia sementara",
    summaryUnavailable: "Ringkasan perbualan tidak tersedia untuk balasan ini",
  },
};

/** Stored context split and retrieval failure state of the latest reply. */
export function ContextUsageTab({ context, language }: { context: ChatContextMeta | null; language: ChatLanguage }) {
  const t = LABELS[language] ?? LABELS.en;
  if (!context) return <p className="text-muted-foreground">{t.empty}</p>;
  const rows = [
    [t.system, context.systemTokens],
    [t.history, context.historyTokens],
    [t.memory, context.memoryTokens],
    [t.knowledge, context.knowledgeTokens],
    [t.tools, context.toolsTokens],
    [t.cached, context.cachedTokens],
    [t.prompt, context.promptTokens],
  ] as const;
  const failures = [
    context.memoryUnavailable ? t.memoryUnavailable : null,
    context.knowledgeUnavailable ? t.knowledgeUnavailable : null,
    context.summaryUnavailable ? t.summaryUnavailable : null,
  ].filter((value): value is string => Boolean(value));
  return (
    <>
      <p className="font-medium">{t.split}</p>
      <dl className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right tabular-nums">{formatTokenCount(value)}</dd>
          </div>
        ))}
      </dl>
      {context.summaryUsed && <p className="text-[11px] text-muted-foreground">{t.summaryUsed}</p>}
      <p className="font-medium">{t.failures}</p>
      {failures.length === 0
        ? <p className="text-[11px] text-muted-foreground">{t.noFailures}</p>
        : <ul className="space-y-0.5 text-[11px] text-amber-800 dark:text-amber-200">{failures.map((failure) => <li key={failure}>{failure}</li>)}</ul>}
    </>
  );
}
