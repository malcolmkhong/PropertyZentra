"use client";

/**
 * [INPUT]: depends on the session memory API, account memory edit/forget and session-forget routes, shared Button/Badge and memory scope labels
 * [OUTPUT]: exports ContextMemoryTab; renders active facts visible to the open chat with source, scope, confidence, usage, inline edit/forget and chat-level forget
 * [POS]: memory tab body inside ContextPanel; fetches one owned session's memory view and never derives scopes client-side
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, Pencil, RefreshCw, Trash2, Undo2, X } from "lucide-react";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/core/utils";
import { displayValue, scopeLabel, type Memory } from "@/components/memory/memory-scope";
import { formatRelative } from "./dock-format";

type SessionFact = Memory & {
  scopeType: string;
  scopeId: string | null;
  assistant: string;
  sourceChatId: string | null;
  sourceMessageId: string | null;
  lastUsedAt: string | null;
  useCount: number;
  canWrite?: boolean;
};

type SessionMemoryPayload = {
  enabled: boolean;
  facts: SessionFact[];
  forgetChatCount: number;
  canWriteAgency?: boolean;
};

const LABELS: Record<ChatLanguage, {
  memoryTab: string;
  refresh: string;
  openChat: string;
  memoryOff: string;
  memoryEmpty: string;
  memoryLoading: string;
  memoryError: string;
  neverUsed: string;
  used: string;
  edit: string;
  save: string;
  cancel: string;
  forget: string;
  forgetChat: string;
  readOnly: string;
  explicit: string;
  inferred: string;
  admin: string;
}> = {
  en: {
    memoryTab: "Memory",
    refresh: "Refresh",
    openChat: "Open a chat to see its memory.",
    memoryOff: "AI memory is off. Turn it on in AI & data consent to use memory.",
    memoryEmpty: "No saved memory is active for this assistant yet.",
    memoryLoading: "Loading memory…",
    memoryError: "Could not load memory for this chat.",
    neverUsed: "Not used yet",
    used: "Used {count}×",
    edit: "Edit",
    save: "Save",
    cancel: "Cancel",
    forget: "Forget",
    forgetChat: "Forget what you told me in this chat",
    readOnly: "Read-only",
    explicit: "Explicit",
    inferred: "AI suggested",
    admin: "Admin",
  },
  zh: {
    memoryTab: "记忆",
    refresh: "刷新",
    openChat: "打开一段对话以查看其记忆。",
    memoryOff: "AI 记忆已关闭。请在 AI 与数据同意中开启。",
    memoryEmpty: "此助手目前没有已保存的有效记忆。",
    memoryLoading: "正在加载记忆…",
    memoryError: "无法加载此对话的记忆。",
    neverUsed: "尚未使用",
    used: "已使用 {count} 次",
    edit: "编辑",
    save: "保存",
    cancel: "取消",
    forget: "忘记",
    forgetChat: "忘记我在这段对话中告诉你的内容",
    readOnly: "只读",
    explicit: "明确保存",
    inferred: "AI 建议",
    admin: "管理员",
  },
  ms: {
    memoryTab: "Memori",
    refresh: "Muat semula",
    openChat: "Buka perbualan untuk melihat memorinya.",
    memoryOff: "Memori AI dimatikan. Hidupkan dalam persetujuan AI & data.",
    memoryEmpty: "Tiada memori aktif tersimpan untuk pembantu ini lagi.",
    memoryLoading: "Memuatkan memori…",
    memoryError: "Tidak dapat memuatkan memori perbualan ini.",
    neverUsed: "Belum digunakan",
    used: "Digunakan {count}×",
    edit: "Edit",
    save: "Simpan",
    cancel: "Batal",
    forget: "Lupakan",
    forgetChat: "Lupakan apa yang saya beritahu dalam perbualan ini",
    readOnly: "Baca sahaja",
    explicit: "Jelas",
    inferred: "Cadangan AI",
    admin: "Admin",
  },
};

function fillLabel(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

async function readSessionMemory(sessionId: string): Promise<SessionMemoryPayload> {
  const response = await fetch(`/api/account/memory/session?sessionId=${encodeURIComponent(sessionId)}`, { cache: "no-store" });
  if (!response.ok) throw new Error("Failed to load chat memory");
  return (await response.json()) as SessionMemoryPayload;
}

async function memoryErrorText(response: Response, fallback: string): Promise<string> {
  const body = (await response.json().catch(() => ({}))) as { error?: unknown };
  return typeof body.error === "string" && body.error ? body.error : fallback;
}

/** Active memory visible to one open chat, with edit/forget and a chat-level forget action. */
export function ContextMemoryTab({
  sessionId,
  language,
  onMemoryChanged,
}: {
  sessionId: string | null;
  language: ChatLanguage;
  onMemoryChanged?: () => void;
}) {
  const t = LABELS[language] ?? LABELS.en;
  const [memory, setMemory] = useState<SessionMemoryPayload | null>(null);
  const [memoryBusy, setMemoryBusy] = useState(false);
  const [memoryError, setMemoryError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [factBusy, setFactBusy] = useState<string | null>(null);
  const [factError, setFactError] = useState<string | null>(null);

  const loadMemory = useCallback(async () => {
    if (!sessionId) {
      setMemory(null);
      return;
    }
    setMemoryBusy(true);
    setMemoryError(null);
    try {
      setMemory(await readSessionMemory(sessionId));
    } catch {
      setMemoryError(t.memoryError);
    } finally {
      setMemoryBusy(false);
    }
  }, [sessionId, t.memoryError]);

  useEffect(() => {
    setEditingId(null);
    setFactError(null);
    setMemory(null);
    void loadMemory();
  }, [loadMemory]);

  const saveEdit = async (id: string) => {
    if (!editValue.trim()) return;
    setFactBusy(id);
    setFactError(null);
    try {
      const response = await fetch(`/api/account/memory/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value: editValue, reason: "Edited from chat context" }),
      });
      if (!response.ok) throw new Error(await memoryErrorText(response, "Could not update memory."));
      setEditingId(null);
      setEditValue("");
      await loadMemory();
      onMemoryChanged?.();
    } catch (error) {
      setFactError(error instanceof Error ? error.message : "Could not update memory.");
    } finally {
      setFactBusy(null);
    }
  };

  const forgetFact = async (id: string) => {
    setFactBusy(id);
    setFactError(null);
    try {
      const response = await fetch(`/api/account/memory/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!response.ok) throw new Error(await memoryErrorText(response, "Could not forget memory."));
      if (editingId === id) setEditingId(null);
      await loadMemory();
      onMemoryChanged?.();
    } catch (error) {
      setFactError(error instanceof Error ? error.message : "Could not forget memory.");
    } finally {
      setFactBusy(null);
    }
  };

  const forgetChat = async () => {
    if (!sessionId) return;
    setFactBusy("chat");
    setFactError(null);
    try {
      const response = await fetch(`/api/account/memory/session?sessionId=${encodeURIComponent(sessionId)}`, { method: "DELETE" });
      if (!response.ok) throw new Error(await memoryErrorText(response, "Could not forget chat memory."));
      await loadMemory();
      onMemoryChanged?.();
    } catch (error) {
      setFactError(error instanceof Error ? error.message : "Could not forget chat memory.");
    } finally {
      setFactBusy(null);
    }
  };

  if (!sessionId) return <p className="text-muted-foreground">{t.openChat}</p>;
  if (memoryBusy && !memory) return <p className="text-muted-foreground">{t.memoryLoading}</p>;
  if (memoryError) return <p className="text-destructive">{memoryError}</p>;
  if (!memory) return null;

  if (!memory.enabled) {
    return (
      <p className="text-muted-foreground">
        {t.memoryOff}{" "}
        <Link href="/account/consent" className="font-semibold text-bronze-dark underline underline-offset-2 dark:text-[#d4af6a]">
          AI &amp; data consent
        </Link>
      </p>
    );
  }

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">{t.memoryTab}</span>
        <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[11px]" onClick={() => void loadMemory()} disabled={memoryBusy}>
          <RefreshCw className={cn("size-3", memoryBusy && "animate-spin")} aria-hidden /> {t.refresh}
        </Button>
      </div>
      {memory.facts.length === 0 && <p className="text-muted-foreground">{t.memoryEmpty}</p>}
      {memory.facts.length > 0 && (
        <ul className="space-y-2">
          {memory.facts.map((fact) => {
            const writable = fact.canWrite !== false;
            const sourceText = fact.sourceType === "assistant_inferred"
              ? t.inferred
              : fact.sourceType === "admin_explicit"
                ? t.admin
                : t.explicit;
            return (
              <li key={fact.id} className="rounded-md border bg-background/60 px-2.5 py-2">
                {editingId === fact.id ? (
                  <div className="space-y-1.5">
                    <input
                      aria-label="Edit memory value"
                      value={editValue}
                      onChange={(event) => setEditValue(event.target.value)}
                      className="w-full rounded-md border bg-background px-2 py-1 text-xs"
                    />
                    <div className="flex gap-1.5">
                      <Button size="xs" disabled={factBusy === fact.id || !editValue.trim()} onClick={() => void saveEdit(fact.id)}>
                        <Check className="size-3" aria-hidden /> {t.save}
                      </Button>
                      <Button size="xs" variant="ghost" disabled={factBusy === fact.id} onClick={() => { setEditingId(null); setEditValue(""); }}>
                        <X className="size-3" aria-hidden /> {t.cancel}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="break-words text-xs font-medium text-foreground">{displayValue(fact.value)}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                      <span className="max-w-full truncate font-mono">{fact.key}</span>
                      <Badge variant="outline" className="h-4 px-1.5 text-[10px]">{scopeLabel(fact.namespace)}</Badge>
                      <span>{sourceText}</span>
                      <span>{Math.round(fact.confidence * 100)}%</span>
                      <span>{fact.lastUsedAt ? fillLabel(t.used, { count: fact.useCount || 1 }) : t.neverUsed}</span>
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {fact.lastUsedAt && <span className="text-[10px] text-muted-foreground">{formatRelative(fact.lastUsedAt, language)}</span>}
                      {writable ? (
                        <>
                          <Button size="xs" variant="ghost" className="h-6 px-1.5 text-[11px]" disabled={factBusy === fact.id} onClick={() => { setEditingId(fact.id); setEditValue(displayValue(fact.value)); }}>
                            <Pencil className="size-3" aria-hidden /> {t.edit}
                          </Button>
                          <Button size="xs" variant="ghost" className="h-6 px-1.5 text-[11px]" disabled={factBusy === fact.id} onClick={() => void forgetFact(fact.id)}>
                            <Trash2 className="size-3" aria-hidden /> {t.forget}
                          </Button>
                        </>
                      ) : (
                        <span className="text-[10px] text-muted-foreground">{t.readOnly}</span>
                      )}
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {factError && <p className="text-destructive">{factError}</p>}
      <Button
        size="xs"
        variant="outline"
        className="w-full"
        disabled={factBusy === "chat" || memory.forgetChatCount === 0}
        onClick={() => void forgetChat()}
      >
        <Undo2 className="size-3" aria-hidden /> {t.forgetChat}
      </Button>
    </>
  );
}
