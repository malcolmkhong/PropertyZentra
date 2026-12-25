"use client";

/**
 * [INPUT]: depends on dock stores, chat session/turn hooks, chat UI parts, memory notice helper, activity discard client and capability memory status
 * [OUTPUT]: AssistantDock with optional hidden launcher; owns header memory badge state, context panel tab state, latest reply context metadata and memory notice undo callback
 * [POS]: chat dock window; mounted lazily and preserves state while hidden after first open; wires session memory controls into HistoryPanel/ContextPanel
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

/**
 * One assistant's chat window (Console / Agent / PropertyZentra Assistant — DESIGN Part D): a floating,
 * draggable, resizable window on desktop and a bottom sheet on a phone. A fresh instance per
 * assistant (ai-dock.tsx keys it), so no messages leak between assistants; position, size and
 * language are shared through the dock store.
 *
 * Parts: dock-header (name, model picker, usage meter, menu), history-panel, chat-scroll (messages,
 * live reply), dock-composer (message box, Stop), action-card (confirmations), use-chat-session,
 * use-dock-turn, use-action-status, assistant-api (typed client). See docs/AI-CHAT-UI.md.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { ASSISTANT_ACTOR_ROLE, AUTO_MODEL, type ActionProposal, type AssistantKey, type AssistantModelOption, type ModelChoice } from "@/lib/ai/assistants/types";
import type { BlockEventHandlers } from "@/components/genui/use-block-event";
import { CHAT_STRINGS, fillText } from "@/lib/chat/chat-i18n";
import { SystemMessage } from "@/components/ui/system-message";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { LINKED_CHAT_PARAM, useDockStore } from "@/components/chat/dock-store";
import { cn } from "@/lib/core/utils";
import type { Attachment, Capabilities, LiveTurn } from "./chat-types";
import { chatMeter } from "./chat-usage";
import { blockProposals, supersededBlockIds } from "./chat-blocks";
import { ChatScroll } from "./chat-scroll";
import { DockComposer } from "./dock-composer";
import { DockHeader } from "./dock-header";
import { DockProvider, type DockContextValue } from "./dock-context";
import { HistoryPanel } from "./history-panel";
import type { ContextTab } from "./context-panel";
import { withMemoryNotice } from "./memory-notice";
import { modelChoiceLabel } from "./model-picker";
import { useDockGeometry } from "./use-dock-geometry";
import { useChatSession } from "./use-chat-session";
import { useDockTurn } from "./use-dock-turn";
import { useActionStatuses } from "./action-card/use-action-status";
import { FOCUS_SCOPE } from "./dock-styles";
import { clearSessions, discardMemoryActivity, fetchCapabilities } from "./assistant-api";

const RESIZE_EDGES = ["n", "s", "e", "w", "ne", "nw", "se", "sw"] as const;

function isModelAllowed(choice: ModelChoice, models: AssistantModelOption[]): boolean {
  return choice === AUTO_MODEL ? models.length > 1 : models.some((option) => option.ref === choice);
}

export function AssistantDock({ assistant, initialCapabilities, hideLauncher = false }: { assistant: AssistantKey; initialCapabilities: Capabilities; hideLauncher?: boolean }) {
  const { open, setOpen, language, setLanguage, linkedChat, openChat } = useDockStore();
  const { isDesktop, geometry, headerHandlers, resizeHandlers } = useDockGeometry(open);
  const t = CHAT_STRINGS[language];

  const [capabilities, setCapabilities] = useState(initialCapabilities);
  const profile = capabilities.assistant;
  const models = useMemo(() => profile?.models ?? [], [profile]);
  const [model, setModel] = useState<ModelChoice | undefined>(profile?.selectedModel);
  /** the choice sent with the next message: the user's pick while it is still allowed, else the default */
  const activeModel = model !== undefined && isModelAllowed(model, models) ? model : profile?.selectedModel;
  const [input, setInput] = useState("");
  const [attachment, setAttachment] = useState<Attachment>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
  const [contextTab, setContextTab] = useState<ContextTab>("summary");
  const composerRef = useRef<HTMLDivElement>(null);

  const refreshCapabilities = useCallback(() => {
    fetchCapabilities(assistant)
      .then((refreshed) => {
        if (!refreshed) return;
        setCapabilities(refreshed);
        // a model the admin removed falls back to the assistant's default, with one notice
        const next = refreshed.assistant;
        if (next && model !== undefined && !isModelAllowed(model, next.models)) {
          setModel(next.selectedModel);
          toast.info(fillText(t.modelRemoved, { model: modelChoiceLabel(next.selectedModel, next.models, t) }));
        }
      })
      .catch(() => {});
  }, [assistant, model, t]);

  // a page loaded from a link to a chat (?aiChat=<sessionId>): open the dock on it and tidy the URL
  useEffect(() => {
    const url = new URL(window.location.href);
    const linked = url.searchParams.get(LINKED_CHAT_PARAM);
    if (!linked) return;
    openChat(linked);
    url.searchParams.delete(LINKED_CHAT_PARAM);
    window.history.replaceState(window.history.state, "", url);
  }, [openChat]);
  const latestSessionId = capabilities.sessions[0]?.id ?? null;
  const [liveTurn, setLiveTurn] = useState<LiveTurn | null>(null);
  // a returning member is asked first ("Welcome back", G13); the other assistants reopen the latest chat as before
  const askWelcomeBack = assistant === "MEMBER";
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);
  const session = useChatSession(assistant, open, askWelcomeBack ? null : latestSessionId, liveTurn !== null);
  // a chat asked for by the page (Approval Center → "Open chat", Q6), also while the dock is mounted already
  const { loadSession } = session;
  if (linkedChat && historyOpen) setHistoryOpen(false);
  useEffect(() => {
    if (!linkedChat) return;
    useDockStore.setState({ linkedChat: null });
    void loadSession(linkedChat.sessionId);
  }, [linkedChat, loadSession]);
  const turn = useDockTurn({ assistant, language, model: activeModel, live: [liveTurn, setLiveTurn], conversation: session, t, onReplied: refreshCapabilities });
  const { messages, setMessages } = session;

  const changeModel = (choice: ModelChoice) => {
    setModel(choice);
    if (messages.length === 0) return;
    const note = fillText(t.switchedModel, { model: modelChoiceLabel(choice, models, t) });
    setMessages((current) => [...current, { id: `notice-${Date.now()}`, role: "SYSTEM", content: note, meta: { notice: "model_switch" }, createdAt: new Date().toISOString() }]);
  };

  // confirmation cards of the conversation and of the reply being written (also cards a block prepared)
  const proposals = useMemo(() => {
    const found: ActionProposal[] = [];
    for (const message of messages) for (const toolCall of message.meta?.tools ?? []) if (toolCall.action) found.push(toolCall.action);
    for (const step of turn.liveTurn?.steps ?? []) if (step.action) found.push(step.action);
    return [...found, ...(turn.liveTurn?.actions ?? []), ...blockProposals(session.blocks)];
  }, [messages, turn.liveTurn, session.blocks]);
  const actions = useActionStatuses({ open, proposals, storedActions: session.storedActions, onDecided: () => void session.refresh() });
  const latestContext = useMemo(() => {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const meta = messages[index]?.meta;
      if (messages[index]?.role === "ASSISTANT" && meta?.contextMeta) return meta.contextMeta;
    }
    return null;
  }, [messages]);

  const prefill = useCallback((text: string) => {
    setInput(text);
    requestAnimationFrame(() => composerRef.current?.querySelector("textarea")?.focus());
  }, []);
  const isAdmin = capabilities.user.role === "ADMIN";
  const { send: sendTurn } = turn;
  const { blocks, updateBlocks } = session;
  const blockHandlers: BlockEventHandlers = useMemo(
    () => ({ lang: language, updateBlocks, sendPrompt: (text, context) => sendTurn(text, null, context) }),
    [language, updateBlocks, sendTurn],
  );
  const supersededIds = useMemo(() => supersededBlockIds(blocks), [blocks]);
  const credits = capabilities.credits;
  const dailyFree = credits.dailyFreeMessages ?? 0;
  /** when the daily free messages reset (G17); undefined without a daily allowance */
  const freeResetsAt = dailyFree > 0 ? turn.freeResetsAt ?? credits.freeResetsAt ?? null : undefined;
  const dock: DockContextValue = useMemo(
    () => ({
      t, language, viewerIsAdmin: isAdmin, actorRole: ASSISTANT_ACTOR_ROLE[assistant], viewerName: capabilities.user.name, isDesktop, actions, prefill,
      blocks, supersededIds, blockHandlers, freeResetsAt,
    }),
    [t, language, isAdmin, assistant, capabilities.user.name, isDesktop, actions, prefill, blocks, supersededIds, blockHandlers, freeResetsAt],
  );

  const free = !(credits.charged ?? (credits.enabled && !credits.exempt));
  const freeToday = !free && dailyFree > 0 ? { left: turn.freeMessagesLeft ?? credits.freeMessagesLeft ?? 0, total: dailyFree, resetsAt: freeResetsAt ?? null } : null;
  const meter = useMemo(() => chatMeter(messages, session.sessionUsage), [messages, session.sessionUsage]);
  const name = profile?.name || t.title;
  const greeting = profile?.greeting || (assistant === "ADMIN" ? t.greetingAdmin : assistant === "AGENT" ? t.greetingAgent : t.greetingMember);
  const starters = profile?.starters.length ? profile.starters : assistant === "ADMIN" ? t.starterAdmin : assistant === "AGENT" ? t.starterAgent : t.starterUser;
  const placeholder = assistant === "ADMIN" ? t.placeholderAdmin : assistant === "AGENT" ? t.placeholderAgent : t.placeholderMember;

  async function send(text?: string) {
    const typed = text ?? input;
    if (text === undefined) setInput("");
    const sent = await turn.send(typed, attachment);
    if (sent) setAttachment(null);
    else if (text === undefined) setInput((current) => current || typed);
  }

  function newChat() {
    setWelcomeDismissed(true);
    session.newChat();
    turn.setError(null);
    setHistoryOpen(false);
    setContextOpen(false);
    setContextTab("summary");
  }

  const undoMemoryNotice = useCallback(async (noticeSessionId: string) => {
    try {
      await discardMemoryActivity(noticeSessionId);
      setMessages((current) => withMemoryNotice(current, noticeSessionId, 0));
      toast.info(t.memoryNoticeUndone);
      refreshCapabilities();
    } catch {
      toast.error(t.errorGeneric);
    }
  }, [refreshCapabilities, setMessages, t]);

  const handleMemoryChanged = useCallback(() => {
    refreshCapabilities();
  }, [refreshCapabilities]);

  async function clearHistory() {
    try {
      await clearSessions(assistant);
      toast.success(t.sessionDeleted);
      newChat();
      refreshCapabilities();
    } catch {
      toast.error(t.errorGeneric);
    }
  }

  const latestChat = capabilities.sessions[0];
  const welcomeBack = askWelcomeBack && latestChat && !welcomeDismissed && !session.sessionId && messages.length === 0
    ? {
        title: latestChat.title,
        onContinue: () => { setWelcomeDismissed(true); void session.loadSession(latestChat.id); },
        onStartNew: () => setWelcomeDismissed(true),
      }
    : null;

  const panel = (
    <DockProvider value={dock}>
      <DockHeader
        assistantName={name}
        models={models}
        model={activeModel ?? ""}
        onModelChange={changeModel}
        free={free}
        meter={meter}
        balanceSen={turn.balanceSen ?? (free ? null : credits.balanceSen)}
        lowCredits={turn.lowCredits}
        freeToday={freeToday}
        memory={capabilities.memory}
        onOpenMemory={() => {
          setHistoryOpen(true);
          setContextOpen(true);
          setContextTab("memory");
        }}
        historyOpen={historyOpen}
        onToggleHistory={() => setHistoryOpen((wasOpen) => !wasOpen)}
        onNewChat={newChat}
        onClose={() => setOpen(false)}
        toolTitles={capabilities.tools.map((tool) => tool.title)}
        language={language}
        onLanguage={setLanguage}
        onClearHistory={() => void clearHistory()}
        isDesktop={isDesktop}
        dragHandlers={isDesktop ? headerHandlers : undefined}
        t={t}
      />
      {historyOpen && (
        <HistoryPanel
          sessions={capabilities.sessions}
          activeId={session.sessionId}
          onOpen={(id) => { setHistoryOpen(false); void session.loadSession(id); }}
          language={language}
          t={t}
          contextOpen={contextOpen}
          onContextOpenChange={setContextOpen}
          contextTab={contextTab}
          onContextTabChange={setContextTab}
          onMemoryChanged={handleMemoryChanged}
          latestContext={latestContext}
        />
      )}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <ChatScroll
          messages={messages}
          liveTurn={turn.liveTurn}
          waitingForReply={session.waitingForReply}
          stopping={turn.stopping}
          newestId={turn.newestId}
          outcomes={session.outcomes}
          greeting={greeting}
          starters={starters}
          onSuggestion={(suggestion) => void send(suggestion)}
          welcomeBack={welcomeBack}
          onUndoMemoryNotice={undoMemoryNotice}
        />
      </div>
      {/* G16: a new answer is announced to screen readers (the text itself is read when reached) */}
      <p className="sr-only" aria-live="polite">{turn.newestId && <span key={turn.newestId}>{fillText(t.replyArrived, { name })}</span>}</p>
      {turn.error && (
        <div role="alert" className="mx-3 mb-1">
          <SystemMessage variant="error" className="text-xs">{turn.error}</SystemMessage>
        </div>
      )}
      <DockComposer
        ref={composerRef}
        value={input}
        onChange={setInput}
        onSend={() => void send()}
        onStop={turn.stop}
        sending={turn.sending}
        attachment={attachment}
        onAttachment={setAttachment}
        placeholder={placeholder}
        waitUntil={turn.waitUntil}
        t={t}
      />
    </DockProvider>
  );

  const waiting = actions.hasPending || session.legacyAwaiting;

  return (
    <>
      {/* the launcher sits above fixed bottom bars: --dock-bottom-offset, see src/hooks/use-dock-bottom-offset.ts */}
      {!hideLauncher && !open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={name}
          className="ph-no-capture fixed bottom-[calc(1.25rem+var(--dock-bottom-offset,0px))] right-5 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-bronze text-white shadow-lg transition-[transform,bottom] hover:scale-105 hover:bg-bronze-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Sparkles className="h-6 w-6" />
          {waiting && <span className="absolute -right-0.5 -top-0.5 h-4 w-4 rounded-full border-2 border-background bg-destructive" aria-hidden />}
        </button>
      )}

      {isDesktop ? (
        open && (
          <div
            role="dialog"
            aria-label={name}
            className="ph-no-capture fixed z-50"
            style={{ left: geometry.x, top: geometry.y, width: geometry.w, height: geometry.h }}
          >
            <div className={cn("flex h-full flex-col overflow-hidden rounded-xl border bg-card shadow-2xl", FOCUS_SCOPE)}>{panel}</div>
            {/* resize handles sit outside the rounded, clipped window and reach 4 px past its edge (corners: 12 px in = the corner radius),
                so the whole rounded corner (and a little around it) grabs the resize (F5) */}
            {RESIZE_EDGES.map((edge) => (
              <div
                key={edge}
                {...resizeHandlers(edge)}
                data-resize-direction={edge}
                className={cn(
                  "absolute bg-transparent",
                  edge === "n" && "inset-x-4 -top-1 h-2.5 cursor-ns-resize",
                  edge === "s" && "inset-x-4 -bottom-1 h-2.5 cursor-ns-resize",
                  edge === "e" && "-right-1 inset-y-4 w-2.5 cursor-ew-resize",
                  edge === "w" && "-left-1 inset-y-4 w-2.5 cursor-ew-resize",
                  edge === "ne" && "-right-1 -top-1 size-4 cursor-nesw-resize",
                  edge === "nw" && "-left-1 -top-1 size-4 cursor-nwse-resize",
                  edge === "se" && "-bottom-1 -right-1 size-4 cursor-nwse-resize",
                  edge === "sw" && "-bottom-1 -left-1 size-4 cursor-nesw-resize",
                )}
                aria-hidden
              />
            ))}
          </div>
        )
      ) : (
        <Drawer open={open} onOpenChange={setOpen} repositionInputs={false}>
          <DrawerContent aria-describedby={undefined} className="ph-no-capture h-[92dvh] max-h-[92dvh] data-[vaul-drawer-direction=bottom]:max-h-[92dvh] data-[vaul-drawer-direction=bottom]:mt-0 bg-card">
            <DrawerTitle className="sr-only">{name}</DrawerTitle>
            <div className={cn("flex min-h-0 flex-1 flex-col", FOCUS_SCOPE)}>{panel}</div>
          </DrawerContent>
        </Drawer>
      )}
    </>
  );
}
