"use client";

/**
 * Floating AI Assistant dock — expandable, draggable, resizable; mounted once
 * in the root layout so conversation context survives navigation across every
 * backend section (and public pages, for signed-in users only — guests never
 * see it: Q1/Qc).
 *
 * UI built on prompt-kit primitives: chat-container, message, response-stream,
 * markdown, tool, reasoning, chain-of-thought, steps, thinking-bar, loader,
 * scroll-button, system-message, prompt-suggestion, prompt-input, source,
 * feedback-bar, file-upload, jsx-preview, code-block, text-shimmer.
 * (image is wired for AI-generated media output — reserved, property photos
 * are regular remote URLs.)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUp, Brain, Check, Coins, Copy, Eraser, History, Languages, Minus, Paperclip, Sparkles, ThumbsDown, ThumbsUp, X,
} from "lucide-react";
import { toast } from "sonner";
import { useSession } from "next-auth/react";
import { Collapsible } from "@/components/ui/collapsible";
import { Message, MessageAvatar, MessageContent } from "@/components/ui/message";
import { ChatContainerRoot, ChatContainerContent, ChatContainerScrollAnchor } from "@/components/ui/chat-container";
import { ResponseStream } from "@/components/ui/response-stream";
import { Tool } from "@/components/ui/tool";
import { Reasoning, ReasoningContent, ReasoningTrigger } from "@/components/ui/reasoning";
import { ChainOfThoughtItem, ChainOfThoughtTrigger, ChainOfThoughtContent } from "@/components/ui/chain-of-thought";
import { StepsItem, StepsTrigger, StepsContent, StepsBar } from "@/components/ui/steps";
import { ThinkingBar } from "@/components/ui/thinking-bar";
import { CircularLoader, WaveLoader } from "@/components/ui/loader";
import { ScrollButton } from "@/components/ui/scroll-button";
import { SystemMessage } from "@/components/ui/system-message";
import { PromptSuggestion } from "@/components/ui/prompt-suggestion";
import { PromptInput, PromptInputTextarea, PromptInputActions, PromptInputAction } from "@/components/ui/prompt-input";
import { Source } from "@/components/ui/source";
import { FeedbackBar } from "@/components/ui/feedback-bar";
import { FileUpload, FileUploadTrigger, FileUploadContent } from "@/components/ui/file-upload";
import { JSXPreview } from "@/components/ui/jsx-preview";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CHAT_LANGUAGES, CHAT_STRINGS, type ChatLanguage } from "@/lib/chat-i18n";
import { useDockStore, DOCK_MIN_W, DOCK_MIN_H, type DockGeometry } from "@/components/chat/dock-store";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type ToolRecord = {
  tool: string;
  title: string;
  catalogId?: string;
  input?: Record<string, unknown>;
  output?: unknown;
  table?: { columns: string[]; rows: (string | number)[][] };
  images?: { url: string; alt: string }[];
  link?: string;
  error?: string;
  forbidden?: boolean;
  pending?: boolean;
  approvalId?: string;
  rejected?: boolean;
  approved?: boolean;
};

type ChatMessage = {
  id: string;
  role: "USER" | "ASSISTANT" | "SYSTEM";
  content: string;
  meta?: {
    tools?: ToolRecord[];
    model?: string;
    promptTokens?: number;
    completionTokens?: number;
    costUsd?: number;
    language?: ChatLanguage;
  } | null;
  createdAt: string;
};

type Capabilities = {
  user: { id: string; name: string; email: string; role: "ADMIN" | "AGENT" | "USER" };
  tools: { name: string; title: string; catalogId: string; description: string; argsHint: string }[];
  credits: { enabled: boolean; exempt: boolean; balanceSen: number };
  sessions: { id: string; title: string; lastMessageAt: string }[];
};

type Attachment = { name: string; text: string } | null;

function rm(sen: number): string {
  return `RM ${(sen / 100).toFixed(2)}`;
}

// ---------------------------------------------------------------------------
// Dock
// ---------------------------------------------------------------------------

export function AiDock() {
  const { open, setOpen, language, setLanguage, geometry, setGeometry } = useDockStore();
  const t = CHAT_STRINGS[language];

  // The dock must never overlay the sign-in page: users heading there are
  // switching accounts (Q-c — login screen stays clean).
  const pathname = usePathname();
  const onAuthPage = pathname?.startsWith("/login") ?? false;

  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [ready, setReady] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [attachment, setAttachment] = useState<Attachment>(null);
  const [feedback, setFeedback] = useState<Record<string, "up" | "down">>({});
  const [newestId, setNewestId] = useState<string | null>(null);
  const [isDesktop, setIsDesktop] = useState(false);
  const [mounted, setMounted] = useState(false);

  const dragRef = useRef<{ startX: number; startY: number; geo: DockGeometry } | null>(null);
  const resizeRef = useRef<{ dir: string; startX: number; startY: number; geo: DockGeometry } | null>(null);
  const pollsLeft = useRef(0);

  // capabilities bootstrap — guests get 401, so the dock never renders for
  // them; re-runs whenever the auth session flips (login/logout) so the dock
  // appears as soon as the user signs in, even mid-page-load races.
  const { data: session, status: sessionStatus } = useSession();
  useEffect(() => {
    if (sessionStatus === "loading") return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/ai/chat/capabilities", { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as Capabilities;
          if (!cancelled) { setCaps(data); setReady(true); }
        } else if (!cancelled) {
          setCaps(null);
          setReady(true);
        }
      } catch {
        if (!cancelled) setReady(true);
      }
    })();
    return () => { cancelled = true; };
  }, [sessionStatus, session?.user?.email]);

  // persisted store rehydrates from localStorage — render only after mount to
  // avoid SSR/client hydration mismatches (panel geometry, open flag)
  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const update = () => setIsDesktop(window.innerWidth >= 640);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  // default geometry on first open
  useEffect(() => {
    if (!open || !isDesktop) return;
    if (geometry.x === 0 && geometry.y === 0) {
      const w = Math.min(420, window.innerWidth - 32);
      const h = Math.min(580, window.innerHeight - 140);
      setGeometry({ x: Math.max(16, window.innerWidth - w - 20), y: Math.max(16, window.innerHeight - h - 90), w, h });
    }
  }, [open, isDesktop, geometry.x, geometry.y, setGeometry]);

  const loadSession = useCallback(async (id: string) => {
    try {
      const res = await fetch(`/api/ai/chat/sessions/${id}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load conversation");
      const data = (await res.json()) as { session: { id: string }; messages: ChatMessage[] };
      setSessionId(data.session.id);
      setMessages(data.messages);
      const pending = data.messages.some((m) => m.meta?.tools?.some((tl) => tl.pending));
      pollsLeft.current = pending ? 30 : 0;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load conversation");
    }
  }, []);

  useEffect(() => {
    if (!open || !caps) return;
    if (!sessionId && caps.sessions.length > 0) void loadSession(caps.sessions[0].id);
  }, [open, caps, sessionId, loadSession]);

  // approval polling — pick up executed AI actions pushed into the session
  useEffect(() => {
    if (!open || !sessionId || pollsLeft.current <= 0) return;
    const timer = setInterval(async () => {
      if (pollsLeft.current <= 0) return;
      pollsLeft.current--;
      try {
        const res = await fetch(`/api/ai/chat/sessions/${sessionId}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { messages: ChatMessage[] };
        const stillPending = data.messages.some((m) => m.meta?.tools?.some((tl) => tl.pending));
        if (!stillPending) pollsLeft.current = 0;
        setMessages((cur) => (data.messages.length !== cur.length ? data.messages : cur));
      } catch { /* keep polling quietly */ }
    }, 10000);
    return () => clearInterval(timer);
  }, [open, sessionId, messages.length]);

  // --- drag & resize ---
  const clampGeo = useCallback((g: DockGeometry): DockGeometry => {
    const w = Math.max(DOCK_MIN_W, Math.min(g.w, window.innerWidth - 24));
    const h = Math.max(DOCK_MIN_H, Math.min(g.h, window.innerHeight - 24));
    const x = Math.min(Math.max(8, g.x), window.innerWidth - w - 8);
    const y = Math.min(Math.max(8, g.y), window.innerHeight - h - 8);
    return { x, y, w, h };
  }, []);

  function onHeaderPointerDown(e: React.PointerEvent) {
    if (!isDesktop) return;
    const target = e.target as HTMLElement;
    if (target.closest("button, select, a, input")) return;
    dragRef.current = { startX: e.clientX, startY: e.clientY, geo: geometry };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  }
  function onHeaderPointerMove(e: React.PointerEvent) {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setGeometry(clampGeo({ ...dragRef.current.geo, x: dragRef.current.geo.x + dx, y: dragRef.current.geo.y + dy }));
  }
  function onHeaderPointerUp() {
    dragRef.current = null;
  }
  function onResizePointerDown(dir: string) {
    return (e: React.PointerEvent) => {
      e.stopPropagation();
      resizeRef.current = { dir, startX: e.clientX, startY: e.clientY, geo: geometry };
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    };
  }
  function onResizePointerMove(e: React.PointerEvent) {
    const r = resizeRef.current;
    if (!r) return;
    const dx = e.clientX - r.startX;
    const dy = e.clientY - r.startY;
    let { x, y, w, h } = r.geo;
    if (r.dir.includes("e")) w = r.geo.w + dx;
    if (r.dir.includes("s")) h = r.geo.h + dy;
    if (r.dir.includes("w")) { w = r.geo.w - dx; x = r.geo.x + dx; }
    if (r.dir.includes("n")) { h = r.geo.h - dy; y = r.geo.y + dy; }
    setGeometry(clampGeo({ x, y, w, h }));
  }
  function onResizePointerUp() {
    resizeRef.current = null;
  }

  // --- send ---
  const send = useCallback(async (text?: string) => {
    const message = (text ?? input).trim();
    if (!message || sending) return;
    setInput("");
    setSending(true);
    setError(null);
    setMessages((cur) => [...cur, { id: `local-${Date.now()}`, role: "USER", content: message + (attachment ? `\n\n[Attached file: ${attachment.name}]` : ""), createdAt: new Date().toISOString() }]);
    try {
      const payload: Record<string, unknown> = { message, language };
      if (sessionId) payload.sessionId = sessionId;
      if (attachment) payload.message = `${message}\n\n--- attached file: ${attachment.name} ---\n${attachment.text}`;
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { sessionId?: string; message?: ChatMessage; error?: string; code?: string };
      if (!res.ok) {
        const msg = data.error || t.errorGeneric;
        setError(msg);
        if (data.code === "INSUFFICIENT_CREDITS") {
          setMessages((cur) => [...cur, { id: `sys-${Date.now()}`, role: "SYSTEM", content: "INSUFFICIENT_CREDITS", createdAt: new Date().toISOString() }]);
        }
        return;
      }
      if (data.sessionId) setSessionId(data.sessionId);
      if (data.message) {
        setMessages((cur) => [...cur, data.message!]);
        setNewestId(data.message.id);
        if (data.message.meta?.tools?.some((tl) => tl.pending)) pollsLeft.current = 30;
      }
      if (attachment) setAttachment(null);
      fetch("/api/ai/chat/capabilities", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (d) setCaps(d as Capabilities); })
        .catch(() => {});
    } catch {
      setError(t.errorGeneric);
    } finally {
      setSending(false);
    }
  }, [input, sending, attachment, sessionId, language, t.errorGeneric]);

  async function newChat() {
    setSessionId(null);
    setMessages([]);
    setError(null);
    setHistoryOpen(false);
    pollsLeft.current = 0;
  }

  async function clearHistory() {
    try {
      await fetch("/api/ai/chat/sessions?all=true", { method: "DELETE" });
      toast.success(t.sessionDeleted);
      await newChat();
      const res = await fetch("/api/ai/chat/capabilities", { cache: "no-store" });
      if (res.ok) setCaps((await res.json()) as Capabilities);
    } catch {
      toast.error(t.errorGeneric);
    }
  }

  function onAttachFile(file: File) {
    const okType = /\.(txt|csv|json|md)$/i.test(file.name);
    if (!okType) { toast.error(t.fileUnsupported); return; }
    if (file.size > 8 * 1024) { toast.error(t.fileTooLarge); return; }
    const reader = new FileReader();
    reader.onload = () => {
      setAttachment({ name: file.name, text: String(reader.result ?? "").slice(0, 8000) });
      toast.success(`${t.attached}: ${file.name}`);
    };
    reader.readAsText(file);
  }

  const starters = caps ? CHAT_STRINGS[language][caps.user.role === "ADMIN" ? "starterAdmin" : caps.user.role === "AGENT" ? "starterAgent" : "starterUser"] : [];

  const hasPending = messages.some((m) => m.meta?.tools?.some((tl) => tl.pending));

  if (!mounted || !ready || !caps || onAuthPage) return null;

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={t.title}
          className="fixed bottom-5 right-5 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-bronze text-white shadow-lg transition-transform hover:scale-105 hover:bg-bronze-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Sparkles className="h-6 w-6" />
          {hasPending && <span className="absolute -right-0.5 -top-0.5 h-4 w-4 rounded-full border-2 border-background bg-destructive" aria-hidden />}
        </button>
      )}

      {open && (
        <div
          role="dialog"
          aria-label={t.title}
          className={cn(
            "fixed z-50 flex flex-col overflow-hidden rounded-xl border bg-card shadow-2xl",
            "max-sm:inset-x-2 max-sm:bottom-2 max-sm:h-[72vh]",
          )}
          style={isDesktop ? { left: geometry.x, top: geometry.y, width: geometry.w, height: geometry.h } : undefined}
        >
          {/* Header (drag handle) */}
          <div
            className="flex h-12 shrink-0 cursor-move touch-none items-center gap-2 border-b bg-background/60 px-3 backdrop-blur"
            onPointerDown={onHeaderPointerDown}
            onPointerMove={onHeaderPointerMove}
            onPointerUp={onHeaderPointerUp}
            onPointerCancel={onHeaderPointerUp}
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-bronze-50">
              <Brain className="h-4 w-4 text-bronze-dark" />
            </span>
            <div className="min-w-0 leading-none">
              <p className="truncate text-sm font-semibold">{t.title}</p>
              <p className="mt-0.5 hidden text-[10px] text-muted-foreground sm:block">
                {caps.user.role === "ADMIN" ? "Admin copilot" : caps.user.role === "AGENT" ? "Agent copilot" : "Property assistant"} · {caps.tools.length} tools
              </p>
            </div>

            <div className="ml-auto flex items-center gap-1">
              {!caps.credits.exempt && caps.credits.enabled && (
                <Link href="/account/credits" className="mr-1 hidden items-center gap-1 rounded-md border bg-muted/50 px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground sm:flex" title={t.topUp}>
                  <Coins className="h-3 w-3 text-bronze" /> {rm(caps.credits.balanceSen)}
                </Link>
              )}
              <div className="flex items-center rounded-md border">
                <Languages className="ml-1.5 h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                <select
                  aria-label={t.language}
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as ChatLanguage)}
                  className="cursor-pointer appearance-none bg-transparent py-1 pl-1 pr-1.5 text-[11px] font-medium outline-none"
                >
                  {CHAT_LANGUAGES.map((l) => (
                    <option key={l.value} value={l.value}>{l.label}</option>
                  ))}
                </select>
              </div>
              <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={t.history} onClick={() => setHistoryOpen((o) => !o)}>
                <History className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={t.newChat} onClick={newChat}>
                <Eraser className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" className="hidden h-8 w-8 sm:flex" aria-label="Collapse" onClick={() => setOpen(false)}>
                <Minus className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Close" onClick={() => setOpen(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* History drawer */}
          {historyOpen && (
            <div className="max-h-48 shrink-0 overflow-y-auto scrollbar-thin border-b bg-background/70 px-2 py-2">
              <div className="mb-1 flex items-center justify-between px-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{t.history}</p>
                <Button variant="ghost" size="sm" className="h-7 text-xs text-destructive" onClick={clearHistory}>
                  <Eraser className="h-3 w-3" /> {t.clearHistory}
                </Button>
              </div>
              {caps.sessions.length === 0 && <p className="px-1 py-2 text-xs text-muted-foreground">{t.noHistory}</p>}
              {caps.sessions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => { setHistoryOpen(false); void loadSession(s.id); }}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-muted",
                    s.id === sessionId && "bg-muted font-medium",
                  )}
                >
                  <History className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="flex-1 truncate">{s.title}</span>
                </button>
              ))}
            </div>
          )}

          {/* Conversation */}
          <div className="relative flex-1 overflow-hidden">
            <ChatScroll
              messages={messages}
              sending={sending}
              newestId={newestId}
              t={t}
              language={language}
              starters={starters}
              onSuggestion={(s) => void send(s)}
              feedback={feedback}
              setFeedback={setFeedback}
            />
          </div>

          {error && (
            <div className="mx-3 mb-1">
              <SystemMessage className="border-destructive/30 bg-destructive/5 text-xs text-destructive">{error}</SystemMessage>
            </div>
          )}

          {/* Input */}
          <div className="shrink-0 border-t bg-background/60 p-2">
            {attachment && (
              <div className="mb-1.5 flex items-center gap-1.5 rounded-md border bg-muted/50 px-2 py-1 text-[11px] text-muted-foreground">
                <Paperclip className="h-3 w-3" /> {t.attached}: <span className="max-w-[180px] truncate font-medium">{attachment.name}</span>
                <button type="button" className="ml-auto rounded p-0.5 hover:bg-muted" aria-label="Remove attachment" onClick={() => setAttachment(null)}>
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
            <PromptInput value={input} onValueChange={setInput} isLoading={sending} onSubmit={() => void send()}>
              {/* Enter submits (handled inside PromptInputTextarea); Shift+Enter inserts a newline */}
              <PromptInputTextarea
                placeholder={t.placeholder}
                className="min-h-[44px] max-h-28 text-sm"
              />
              <PromptInputActions className="justify-between pt-1">
                <div className="flex items-center gap-1">
                  <FileUpload
                    onFilesSelected={(files: FileList) => { if (files[0]) onAttachFile(files[0]); }}
                    className="w-auto"
                  >
                    <FileUploadTrigger asChild>
                      <PromptInputAction tooltip={t.attachFile} className="h-8 w-8">
                        <Paperclip className="h-4 w-4" />
                      </PromptInputAction>
                    </FileUploadTrigger>
                    <FileUploadContent>Drop your file here</FileUploadContent>
                  </FileUpload>
                </div>
                <PromptInputAction tooltip={t.send} className="rounded-full bg-bronze text-white hover:bg-bronze-dark hover:text-white h-9 w-9">
                  {sending ? <WaveLoader className="h-4 w-4" /> : <ArrowUp className="h-4 w-4" />}
                </PromptInputAction>
              </PromptInputActions>
            </PromptInput>
          </div>

          {/* Resize handles (desktop) */}
          {isDesktop && (
            <div className="pointer-events-none">
              {(["n", "s", "e", "w", "ne", "nw", "se", "sw"] as const).map((dir) => (
                <div
                  key={dir}
                  onPointerDown={onResizePointerDown(dir)}
                  onPointerMove={onResizePointerMove}
                  onPointerUp={onResizePointerUp}
                  className={cn(
                    "pointer-events-auto absolute bg-transparent",
                    dir === "n" && "inset-x-3 top-0 h-1.5 cursor-ns-resize",
                    dir === "s" && "inset-x-3 bottom-0 h-1.5 cursor-ns-resize",
                    dir === "e" && "right-0 inset-y-3 w-1.5 cursor-ew-resize",
                    dir === "w" && "left-0 inset-y-3 w-1.5 cursor-ew-resize",
                    dir === "ne" && "right-0 top-0 h-3 w-3 cursor-nesw-resize",
                    dir === "nw" && "left-0 top-0 h-3 w-3 cursor-nwse-resize",
                    dir === "se" && "bottom-0 right-0 h-3 w-3 cursor-nwse-resize",
                    dir === "sw" && "bottom-0 left-0 h-3 w-3 cursor-nesw-resize",
                  )}
                  aria-hidden
                />
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Conversation body
// ---------------------------------------------------------------------------

function ChatScroll({
  messages,
  sending,
  newestId,
  t,
  language,
  starters,
  onSuggestion,
  feedback,
  setFeedback,
}: {
  messages: ChatMessage[];
  sending: boolean;
  newestId: string | null;
  t: (typeof CHAT_STRINGS)["en"];
  language: ChatLanguage;
  starters: readonly string[];
  onSuggestion: (s: string) => void;
  feedback: Record<string, "up" | "down">;
  setFeedback: (f: Record<string, "up" | "down">) => void;
}) {
  return (
    <ChatContainerRoot className="h-full">
      <ChatContainerContent className="flex flex-col gap-4 px-3 py-4 pb-8">
        {messages.length === 0 && !sending && (
          <div className="flex min-h-[60vh] flex-1 flex-col items-center justify-center gap-4 py-6">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-bronze-50">
              <Sparkles className="h-6 w-6 text-bronze-dark" />
            </span>
            <p className="max-w-[260px] text-center text-sm text-muted-foreground">{CHAT_STRINGS[language].placeholder}</p>
            <div className="flex max-w-full flex-wrap justify-center gap-2 px-2">
              {starters.slice(0, 4).map((s) => (
                <PromptSuggestion key={s} onClick={() => onSuggestion(s)} className="max-w-[300px] truncate">{s}</PromptSuggestion>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) =>
          m.role === "USER" ? (
            <Message key={m.id} className="justify-end">
              <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-bronze px-3.5 py-2.5 text-sm leading-relaxed text-white shadow-sm">
                <p className="whitespace-pre-wrap break-words">{m.content}</p>
              </div>
              <MessageAvatar src="" alt="You" fallback="You" className="order-2" />
            </Message>
          ) : m.role === "SYSTEM" ? (
            <SystemMessage key={m.id} className="border-destructive/30 bg-destructive/5 text-xs">
              {m.content === "INSUFFICIENT_CREDITS" ? (
                <span className="flex flex-wrap items-center gap-1.5">
                  {CHAT_STRINGS[language].insufficientCredits}
                  <Link href="/account/credits" className="font-semibold text-bronze-dark underline underline-offset-2">
                    {CHAT_STRINGS[language].topUp}
                  </Link>
                </span>
              ) : (
                m.content
              )}
            </SystemMessage>
          ) : (
            <AssistantMessage key={m.id} message={m} isNewest={m.id === newestId} t={t} feedback={feedback} setFeedback={setFeedback} />
          ),
        )}

        {sending && (
          <div className="flex items-center gap-2 pl-1">
            <MessageAvatar src="" alt="AI" fallback={<Sparkles className="h-3.5 w-3.5" />} />
            <ThinkingBar text={t.thinking} className="flex-1" />
          </div>
        )}
      </ChatContainerContent>
      <ChatContainerScrollAnchor />
      <ScrollButton className="absolute bottom-2 left-1/2 z-10 -translate-x-1/2" />
    </ChatContainerRoot>
  );
}

function AssistantMessage({
  message,
  isNewest,
  t,
  feedback,
  setFeedback,
}: {
  message: ChatMessage;
  isNewest: boolean;
  t: (typeof CHAT_STRINGS)["en"];
  feedback: Record<string, "up" | "down">;
  setFeedback: (f: Record<string, "up" | "down">) => void;
}) {
  const tools = message.meta?.tools ?? [];
  const links = tools.map((tl) => tl.link).filter((l): l is string => !!l);
  const photos = tools.flatMap((tl) => tl.images ?? []).filter((i) => !!i.url);
  const tables = tools.filter((tl) => tl.table).map((tl) => tl.table!);
  const propertyCards = extractPropertyCards(tools);

  return (
    <Message>
      <MessageAvatar src="" alt="AI" fallback={<Sparkles className="h-3.5 w-3.5" />} />
      <div className="flex max-w-[92%] flex-col gap-2">
        {isNewest ? (
          <div className="text-sm leading-relaxed">
            <ResponseStream textStream={message.content} mode="typewriter" speed={70} />
          </div>
        ) : (
          <MessageContent markdown className="text-sm leading-relaxed">
            {message.content}
          </MessageContent>
        )}

        {/* Property photos returned by tools (regular remote URLs) */}
        {photos.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {photos.slice(0, 3).map((img, i) => (
              <img key={`${img.url}-${i}`} src={img.url} alt={img.alt} className="h-28 w-auto rounded-lg border object-cover" loading="lazy" />
            ))}
          </div>
        )}

        {/* Featured listing card (rendered via the jsx-preview primitive) */}
        {propertyCards && <PropertyCardPreview card={propertyCards} t={t} />}

        {/* Structured tables */}
        {tables.length > 0 && <ToolTable tables={tables} />}

        {/* Tool executions — Reasoning > ChainOfThought > Steps > Tool */}
        {tools.length > 0 && (
          <div className="flex flex-col gap-2">
            <Reasoning className="w-full">
              <ReasoningTrigger>
                <Badge variant="outline" className="gap-1.5 font-normal text-muted-foreground">
                  <Brain className="h-3 w-3 text-bronze" />
                  {t.actions} ({tools.length})
                </Badge>
              </ReasoningTrigger>
              <ReasoningContent className="w-full">
                <div className="flex flex-col gap-1.5">
                  {tools.map((tl, i) => (
                    <Collapsible key={`${tl.tool}-${i}`}>
                      <ChainOfThoughtItem>
                        <ChainOfThoughtTrigger>
                          <span className="flex items-center gap-1.5 text-xs">
                            {tl.pending ? (
                              <CircularLoader className="h-3.5 w-3.5" />
                            ) : tl.error ? (
                              <X className="h-3.5 w-3.5 text-destructive" />
                            ) : (
                              <Check className="h-3.5 w-3.5 text-emerald-700" />
                            )}
                            <span className="font-medium">{tl.title}</span>
                            <span className="font-mono text-[10px] text-muted-foreground">{tl.catalogId}</span>
                          </span>
                        </ChainOfThoughtTrigger>
                        <ChainOfThoughtContent>
                          <div className="mt-2 flex gap-3">
                            <StepsBar />
                            <div className="flex-1 space-y-2">
                              <StepsItem>
                                <StepsTrigger leftIcon={<Check className="h-3.5 w-3.5" />}>
                                  {tl.pending ? t.awaitingApproval : tl.rejected ? t.rejected : tl.approved ? t.executedByApproval : tl.error ?? (tl.input ? JSON.stringify(tl.input) : "")}
                                </StepsTrigger>
                                <StepsContent>
                                  <Tool
                                    toolPart={{
                                      type: "tool-call",
                                      state: tl.pending ? "input-available" : tl.error ? "output-error" : "output-available",
                                      input: (tl.input ?? {}) as Record<string, unknown>,
                                      output: (typeof tl.output === "object" && tl.output !== null ? tl.output : { summary: String(tl.output ?? "") }) as Record<string, unknown>,
                                      errorText: tl.error,
                                      toolCallId: `${tl.tool}-${i}`,
                                    }}
                                    defaultOpen={false}
                                    className="bg-background"
                                  />
                                </StepsContent>
                              </StepsItem>
                            </div>
                          </div>
                        </ChainOfThoughtContent>
                      </ChainOfThoughtItem>
                    </Collapsible>
                  ))}
                </div>
              </ReasoningContent>
            </Reasoning>

            {tools.some((tl) => tl.pending) && (
              <SystemMessage className="border-bronze-100 bg-bronze-50/70 text-xs text-bronze-dark">
                {t.awaitingApproval}
              </SystemMessage>
            )}
          </div>
        )}

        {/* Related links */}
        {links.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {Array.from(new Set(links)).slice(0, 3).map((link) => (
              <Source key={link} href={link}>
                {t.openLink}: {link.replace(/^\//, "")}
              </Source>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <MessageCopyButton text={message.content} t={t} />
          <FeedbackBar
            className={cn("py-0", !feedback[message.id] && "opacity-60 hover:opacity-100")}
            title={feedback[message.id] ? t.feedbackThanks : t.feedbackTitle}
            onHelpful={() => setFeedback({ ...feedback, [message.id]: "up" })}
            onNotHelpful={() => setFeedback({ ...feedback, [message.id]: "down" })}
          />
        </div>
      </div>
    </Message>
  );
}

function MessageCopyButton({ text, t }: { text: string; t: (typeof CHAT_STRINGS)["en"] }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={t.copy}
      className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch { /* clipboard unavailable */ }
      }}
    >
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

function ToolTable({ tables }: { tables: { columns: string[]; rows: (string | number)[][] }[] }) {
  return (
    <div className="flex flex-col gap-2">
      {tables.map((tbl, ti) => (
        <div key={ti} className="overflow-x-auto rounded-lg border">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b bg-muted/50">
                {tbl.columns.map((c) => (
                  <th key={c} className="px-2.5 py-1.5 text-left font-medium text-muted-foreground">{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tbl.rows.slice(0, 10).map((row, ri) => (
                <tr key={ri} className="border-b last:border-0">
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-2.5 py-1.5">{String(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

type PropertyCard = { title: string; price: string; city: string; bedrooms: number; bathrooms: number; propertyType: string; slug: string };

function extractPropertyCards(tools: ToolRecord[]): PropertyCard | null {
  for (const tl of tools) {
    const out = tl.output as { kind?: string; items?: PropertyCard[] } | undefined;
    if (out && out.kind === "property_cards" && Array.isArray(out.items) && out.items.length > 0) {
      return out.items[0];
    }
  }
  return null;
}

/** Uses the jsx-preview primitive: renders a deterministic card markup (client-built, not LLM-generated). */
function PropertyCardPreview({ card, t }: { card: PropertyCard; t: (typeof CHAT_STRINGS)["en"] }) {
  const jsx = `<div className="rounded-xl border p-3 w-full"><p className="text-xs uppercase tracking-wide text-neutral-500">Featured listing</p><h3 className="mt-1 text-base font-semibold">${escapeHtml(card.title)}</h3><p className="mt-0.5 text-sm font-semibold text-[#8a6d3b]">${escapeHtml(card.price)}</p><p className="mt-0.5 text-xs text-neutral-500">${escapeHtml(card.city)} · ${card.bedrooms} bd · ${card.bathrooms} ba · ${escapeHtml(card.propertyType)}</p></div>`;
  return (
    <div className="flex w-full flex-col gap-1">
      <JSXPreview jsx={jsx} />
      <Link href={`/property/${card.slug}`} className="text-xs font-medium text-bronze-dark hover:underline">
        {t.openLink}: /property/{card.slug}
      </Link>
    </div>
  );
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
