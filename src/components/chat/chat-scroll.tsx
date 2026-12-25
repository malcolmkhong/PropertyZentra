"use client";

/**
 * [INPUT]: depends on dock context, chat message types and reply renderers, including assistant-message, action cards and GenUI blocks
 * [OUTPUT]: exports ChatScroll for the dock conversation body, live reply, card result lines and memory suggestion notice with Undo
 * [POS]: message stream view of the AI dock; renders system notices locally and delegates replies to AssistantMessage
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Conversation body of the AI dock: empty-state greeting and starters, messages, notices and the live progress of the reply being worked on.
 */
import Link from "next/link";
import { CornerDownRight, Sparkles, Undo2 } from "lucide-react";
import { Message, MessageAvatar } from "@/components/ui/message";
import { ChatContainerRoot, ChatContainerContent, ChatContainerScrollAnchor } from "@/components/ui/chat-container";
import { ThinkingBar } from "@/components/ui/thinking-bar";
import { ScrollButton } from "@/components/ui/scroll-button";
import { SystemMessage } from "@/components/ui/system-message";
import { PromptSuggestion } from "@/components/ui/prompt-suggestion";
import type { ActionProposal } from "@/lib/ai/assistants/types";
import { cn } from "@/lib/core/utils";
import type { ApprovalOutcomes, ChatMessage, LiveTurn } from "./chat-types";
import { AssistantAvatar, AssistantMessage } from "./assistant-message";
import { AiProcess } from "./ai-process";
import { ActionCards } from "./action-card";
import { useDock } from "./dock-context";
import { MessageBlocks } from "@/components/genui/message-blocks";
import { genuiStrings } from "@/lib/genui/i18n";
import { fillText } from "@/lib/chat/chat-i18n";
import { componentSpec } from "@/lib/genui/registry";
import { replyBlocks, runBlockOf } from "./chat-blocks";
import { ResultText } from "./result-text";
import { resetLine } from "./dock-format";
import { WelcomeBack, type WelcomeBackOffer } from "./welcome-back";

export function ChatScroll({ messages, liveTurn, waitingForReply, stopping, newestId, outcomes, greeting, starters, onSuggestion, welcomeBack, onUndoMemoryNotice }: {
  messages: ChatMessage[];
  /** the reply being worked on right now (null when idle) */
  liveTurn: LiveTurn | null;
  /** the page was reloaded while a reply was being written; it is still on its way */
  waitingForReply: boolean;
  /** Stop was pressed: the stored "Stopped" reply is on its way */
  stopping: boolean;
  newestId: string | null;
  outcomes: ApprovalOutcomes;
  greeting: string;
  starters: readonly string[];
  onSuggestion: (suggestion: string) => void;
  /** a returning member's earlier chat: "Welcome back" instead of the greeting (G13) */
  welcomeBack?: WelcomeBackOffer | null;
  /** Undo action for the local memory suggestion notice (dismisses pending session drafts) */
  onUndoMemoryNotice?: (sessionId: string) => void | Promise<void>;
}) {
  const { t, blocks, language } = useDock();
  return (
    <ChatContainerRoot className="h-full">
      <ChatContainerContent className="flex flex-col gap-4 px-3 py-4 pb-14">
        {messages.length === 0 && !liveTurn && (
          <div className="flex min-h-full flex-1 flex-col items-center justify-center gap-4 py-6">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-bronze-50">
              <Sparkles className="h-6 w-6 text-bronze-dark" aria-hidden />
            </span>
            {welcomeBack ? (
              <WelcomeBack offer={welcomeBack} t={t} />
            ) : (
              <>
                <h3 className="max-w-[300px] text-balance text-center font-serif text-lg leading-snug">{greeting}</h3>
                <div role="group" aria-label={greeting} className="flex max-w-full flex-wrap justify-center gap-2 px-2">
                  {starters.slice(0, 4).map((starter) => (
                    <PromptSuggestion key={starter} onClick={() => onSuggestion(starter)} className="h-auto min-h-9 max-w-full whitespace-normal py-1.5 text-left">{starter}</PromptSuggestion>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {messages.map((message) =>
          message.meta?.actionResult ? (
            <ActionResultLine key={message.id} message={message} />
          ) : message.role === "ASSISTANT" && runBlockOf(message, blocks) ? (
            <QuietLine key={message.id}>{genuiStrings(language).runResultAbove}</QuietLine>
          ) : message.role === "USER" ? (
            <Message key={message.id} className="justify-end">
              <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-bronze px-3.5 py-2.5 text-sm leading-relaxed text-white shadow-sm">
                <p className="whitespace-pre-wrap break-words">{message.content}</p>
                {/* sent from a block's button ("Compare these" on the listing cards) */}
                {message.meta?.context && (
                  <p className="mt-1 flex items-center gap-1 text-[11px] text-white/80">
                    <CornerDownRight className="size-3 shrink-0" aria-hidden />
                    {componentSpec(message.meta.context.component)?.title[language] ?? message.meta.context.alias}
                  </p>
                )}
              </div>
              <MessageAvatar src="" alt="You" fallback="You" className="order-2" />
            </Message>
          ) : message.role === "SYSTEM" ? (
            <Notice key={message.id} message={message} onUndoMemoryNotice={onUndoMemoryNotice} />
          ) : (
            <AssistantMessage key={message.id} message={message} isNewest={message.id === newestId} outcomes={outcomes} />
          ),
        )}

        {liveTurn && <LiveReply turn={liveTurn} outcomes={outcomes} />}
        {!liveTurn && waitingForReply && (
          <Message>
            <AssistantAvatar />
            <ThinkingBar text={stopping ? t.stopping : t.stillWorking} className="min-w-0 flex-1 text-sm" />
          </Message>
        )}
      </ChatContainerContent>
      <ChatContainerScrollAnchor />
      <ScrollButton className="absolute bottom-2 left-1/2 z-10 -translate-x-1/2" />
    </ChatContainerRoot>
  );
}

/** A SYSTEM row: the model-switch divider, credits warning, memory suggestion notice, or a message posted by the platform. */
function Notice({ message, onUndoMemoryNotice }: { message: ChatMessage; onUndoMemoryNotice?: (sessionId: string) => void | Promise<void> }) {
  const { t, freeResetsAt } = useDock();
  if (message.meta?.notice === "model_switch") {
    return (
      <div role="status" className="flex items-center gap-2 text-[11px] text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        {message.content}
        <span className="h-px flex-1 bg-border" />
      </div>
    );
  }
  if (message.meta?.notice === "insufficient_credits") {
    return (
      <SystemMessage variant="warning" className="text-xs">
        <span className="flex flex-wrap items-center gap-1.5">
          {t.insufficientCredits}
          <Link href="/account/credits" className="font-semibold text-bronze-dark underline underline-offset-2">{t.topUp}</Link>
        </span>
        {/* G17: the daily free messages come back at Malaysia midnight */}
        {freeResetsAt !== undefined && <span className="mt-0.5 block text-[11px]">{resetLine(t.resetsAt, freeResetsAt)}</span>}
      </SystemMessage>
    );
  }
  if (message.meta?.notice === "memory_suggestion") {
    const count = message.meta.memoryDraftCount ?? 1;
    const text = count > 1 ? fillText(t.memorySuggestionsReady, { count }) : t.memorySuggestionReady;
    const sessionId = message.meta.memorySessionId;
    return (
      <SystemMessage className="border-[#d4af6a]/40 bg-[#f7e7ce]/20 text-xs text-[#6b532d] dark:text-[#e8d2aa]">
        <span className="flex flex-wrap items-center gap-1.5">
          <Sparkles className="size-3 text-[#b08d57] dark:text-[#d4af6a]" aria-hidden />
          {text} —{" "}
          <Link href="/account/home-search" className="font-semibold text-bronze-dark underline underline-offset-2 dark:text-[#e8d2aa]">
            {t.reviewMemory}
          </Link>
          {onUndoMemoryNotice && sessionId && (
            <>
              {" · "}
              <button
                type="button"
                onClick={() => void onUndoMemoryNotice(sessionId)}
                className="inline-flex items-center gap-1 font-semibold text-bronze-dark underline underline-offset-2 hover:text-bronze dark:text-[#e8d2aa]"
              >
                <Undo2 className="size-3" aria-hidden />
                {t.memoryNoticeUndo}
              </button>
            </>
          )}
        </span>
      </SystemMessage>
    );
  }
  return <SystemMessage className="border-destructive/30 bg-destructive/5 text-xs">{message.content}</SystemMessage>;
}

/** One quiet line under the reply that holds the real status (a confirmation card, a run's progress card). */
function QuietLine({ failed, children }: { failed?: boolean; children: React.ReactNode }) {
  return (
    <p className={cn("flex items-start gap-1.5 pl-10 text-xs text-muted-foreground", failed && "text-destructive")}>
      <CornerDownRight className="mt-0.5 size-3 shrink-0" aria-hidden />
      <span className="whitespace-pre-wrap break-words">{children}</span>
    </p>
  );
}

/**
 * The platform's result message for a confirmation card: the card above holds the status. A result
 * that started a background run carries the run's progress block (meta.ui): it shows under the line.
 */
function ActionResultLine({ message }: { message: ChatMessage }) {
  const { language, actorRole, isDesktop, blocks, supersededIds, blockHandlers } = useDock();
  const failed = message.meta?.actionResult?.state === "FAILED" || message.meta?.actionResult?.state === "REJECTED";
  const own = replyBlocks(message, blocks);
  // a path in the result is a button, unless the post shows the file as a block (file-download) already
  const line = <QuietLine failed={failed}><ResultText text={message.content} links={!own?.length} /></QuietLine>;
  if (!own?.length) return line;
  return (
    <div className="flex flex-col gap-2">
      {line}
      <div className="pl-10">
        <MessageBlocks blocks={own} shownApprovalIds={new Set()} supersededIds={supersededIds} lang={language} role={actorRole} isDesktop={isDesktop} readOnly={false} handlers={blockHandlers} />
      </div>
    </div>
  );
}

/** Steps so far (panel open), the changes prepared so far, the blocks so far, and what the AI is doing now: "Thinking…" or the running step ("Search listings…"). */
function LiveReply({ turn, outcomes }: { turn: LiveTurn; outcomes: ApprovalOutcomes }) {
  const { t, viewerIsAdmin, language, actorRole, isDesktop, blockHandlers } = useDock();
  // parallel reads: the label names the first of the steps still running
  const runningStep = turn.openSteps > 0 ? turn.steps[turn.steps.length - turn.openSteps] : undefined;
  const proposals = new Map<string, ActionProposal>();
  for (const step of turn.steps) if (step.action) proposals.set(step.action.approvalId, step.action);
  for (const action of turn.actions) proposals.set(action.approvalId, action);
  return (
    <Message>
      <AssistantAvatar />
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-1.5">
        <ThinkingBar text={runningStep ? `${runningStep.title}…` : t.thinking} className="text-sm" />
        <AiProcess steps={turn.steps} outcomes={outcomes} isAdmin={viewerIsAdmin} isLive workingSteps={turn.openSteps} liveReasoning={turn.reasoning} t={t} />
        <ActionCards proposals={[...proposals.values()]} />
        {/* blocks stream in while the AI works: a skeleton per running look-up, then its cards / chart / table */}
        <MessageBlocks
          blocks={Object.values(turn.blocks)}
          shownApprovalIds={new Set(proposals.keys())}
          lang={language}
          role={actorRole}
          isDesktop={isDesktop}
          readOnly
          handlers={blockHandlers}
        />
      </div>
    </Message>
  );
}
