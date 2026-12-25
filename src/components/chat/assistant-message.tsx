"use client";

/**
 * [INPUT]: depends on dock context, markdown/GenUI renderers, reply feedback API, usage display and MemoryChip
 * [OUTPUT]: exports AssistantAvatar and AssistantMessage for one stored reply with steps, blocks, links, memory chip, knowledge-unavailable badge, feedback, usage and context split
 * [POS]: reply renderer of the AI dock; renders safe meta.memory through MemoryChip and never resolves fact values from chat metadata
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * One AI reply in the dock (DESIGN D1 order): how the AI worked → confirmation cards → answer
 * text → GenUI blocks (cards, charts, tables, photos; an old reply's photos, listing card and
 * tables through the legacy adapter) → related links → memory chip, copy, 👍 / 👎 (saved) and the usage line.
 */
import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, Copy, Sparkles, Square, ThumbsDown, ThumbsUp } from "lucide-react";
import { toast } from "sonner";
import type { MessageFeedback } from "@/lib/ai/assistants/types";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Message, MessageAction, MessageActions, MessageContent } from "@/components/ui/message";
import { useTextStream } from "@/components/ui/response-stream";
import { SystemMessage } from "@/components/ui/system-message";
import { cn } from "@/lib/core/utils";
import { pageLabelFor } from "@/lib/ai/page-links";
import type { ChatStrings } from "@/lib/chat/chat-i18n";
import type { ApprovalOutcomes, ChatMessage, ToolRecord } from "./chat-types";
import { legacyBlocks } from "@/lib/genui/legacy";
import { readableMarkdownTables } from "./markdown-tables";
import { AiProcess } from "./ai-process";
import { ActionCards } from "./action-card";
import { MessageUsage } from "./message-usage";
import { MemoryChip } from "./memory-chip";
import { ScrollHint } from "./scroll-hint";
import { saveFeedback } from "./assistant-api";
import { useDock } from "./dock-context";
import { anchoredAliases, replyBlocks, replyParts, withoutAnchors } from "./chat-blocks";
import type { UiBlock } from "@/lib/genui/types";
import { MessageBlocks } from "@/components/genui/message-blocks";

/** Reply text styling (markdown bubble; a wide table scrolls inside it, ScrollHint shades the hidden side); shared by the stored and the newest reply. */
const REPLY_TEXT_CLASS =
  "w-fit max-w-full overflow-x-auto text-sm leading-relaxed [&_li]:ml-4 [&_ol]:list-decimal [&_ul]:list-disc [&_table]:my-1 [&_table]:text-xs [&_td]:px-2 [&_td]:py-1 [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_tr]:border-b";

/** Reply action buttons: 28 px on desktop, 44 px tap targets on a phone. */
const ACTION_BUTTON = "flex size-7 items-center justify-center rounded-md transition-colors hover:bg-muted hover:text-foreground max-sm:size-11";

type LinkChip = { href: string; label: string };

/**
 * Related-link chip of a step: the page name ("Agent portal → Leads"), never the raw path (F20).
 * Older records have no `linkLabel`; a full URL of an outside site shows its host name.
 */
function linkChip(toolCall: ToolRecord): LinkChip | null {
  const href = toolCall.link;
  if (!href) return null;
  if (toolCall.linkLabel) return { href, label: toolCall.linkLabel };
  let path = href;
  let host: string | null = null;
  if (/^https?:\/\//.test(href)) {
    try {
      const url = new URL(href);
      path = url.pathname;
      host = url.hostname.replace(/^www\./, "");
    } catch { /* keep the text */ }
  }
  return { href, label: pageLabelFor(path) ?? host ?? path.replace(/^\//, "") };
}

/** The AI's round avatar (sparkles icon); same size as the kit's `MessageAvatar`, which only takes text fallbacks. */
export function AssistantAvatar() {
  return (
    <Avatar className="h-8 w-8 shrink-0">
      <AvatarFallback>
        <Sparkles className="h-3.5 w-3.5" />
      </AvatarFallback>
    </Avatar>
  );
}

export function AssistantMessage({ message, isNewest, outcomes }: {
  message: ChatMessage;
  /** the reply that just arrived to the user's own message (revealed progressively; its first card takes focus) */
  isNewest: boolean;
  outcomes: ApprovalOutcomes;
}) {
  const { t, viewerIsAdmin, language, actorRole, isDesktop, blocks, supersededIds, blockHandlers } = useDock();
  const tools = message.meta?.tools ?? [];
  const proposals = tools.flatMap((toolCall) => (toolCall.action ? [toolCall.action] : []));
  const links = [...new Map(tools.map(linkChip).filter((chip): chip is LinkChip => chip !== null).map((chip) => [chip.href, chip])).values()];
  const usage = message.meta?.usage;
  const shownApprovalIds = new Set(proposals.map((proposal) => proposal.approvalId));
  /** the reply's GenUI blocks; a reply from before GenUI shows its photos, listing card and tables as before (read-only legacy blocks) */
  const ownBlocks = useMemo(() => replyBlocks(message, blocks), [message, blocks]);
  const replyUi = useMemo(() => ownBlocks ?? legacyBlocks(message, { lang: language, role: actorRole }), [ownBlocks, message, language, actorRole]);
  // inline anchors ([[b2]]) place a new reply's blocks inside the answer; the others follow the text (old replies have none)
  const anchored = useMemo(() => (ownBlocks ? anchoredAliases(message.content, ownBlocks) : new Set<string>()), [ownBlocks, message.content]);
  const anchorBlocks = replyUi.filter((block) => anchored.has(block.alias));
  const trailingBlocks = replyUi.filter((block) => !anchored.has(block.alias));
  // Copy takes a new reply's block text along (cards, tables the answer only refers to); old replies copy their text as before
  const copyText = ownBlocks
    ? [withoutAnchors(message.content), ...ownBlocks.filter((block) => block.status === "ready" || block.status === "done").map((block) => block.fallback)].filter(Boolean).join("\n\n")
    : message.content;
  const renderBlocks = (shown: UiBlock[]) => (
    <MessageBlocks
      blocks={shown}
      shownApprovalIds={shownApprovalIds}
      supersededIds={supersededIds}
      lang={language}
      role={actorRole}
      isDesktop={isDesktop}
      readOnly={false}
      handlers={blockHandlers}
    />
  );
  // replies from before confirmation cards: the approval notice stays until the decision is posted
  const legacyAwaiting = tools.some((toolCall) => !toolCall.action && toolCall.pending && !(toolCall.approvalId && outcomes.has(toolCall.approvalId)));

  return (
    <Message className="group/reply">
      <AssistantAvatar />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <AiProcess steps={tools} answerReasoning={message.meta?.reasoning} outcomes={outcomes} isAdmin={viewerIsAdmin} t={t} />
        <ActionCards proposals={proposals} focusFirst={isNewest} />

        {/* the user pressed Stop: the text below lists what was done before it */}
        {message.meta?.stopped && (
          <span className="inline-flex w-fit items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            <Square className="size-2.5 fill-current" aria-hidden /> {t.stoppedLabel}
          </span>
        )}

        {isNewest ? (
          <NewestReplyText text={readableMarkdownTables(message.content)} anchorBlocks={anchorBlocks} renderBlocks={renderBlocks} />
        ) : (
          <ReplyText text={readableMarkdownTables(message.content)} anchorBlocks={anchorBlocks} renderBlocks={renderBlocks} />
        )}

        {/* GenUI blocks: cards, charts, tables, photos of the steps (the reply's own confirmation cards stay above) */}
        {renderBlocks(trailingBlocks)}

        {legacyAwaiting && (
          <SystemMessage className="border-bronze-100 bg-bronze-50/70 text-xs text-bronze-dark">
            {t.awaitingApproval}
          </SystemMessage>
        )}

        {message.meta?.knowledge?.unavailable && (
          <p role="status" className="rounded-md border border-amber-300/60 bg-amber-50/50 px-2 py-1 text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-200">
            {language === "zh" ? "知识库暂时不可用" : language === "ms" ? "Pengetahuan tidak tersedia sementara" : "Knowledge temporarily unavailable"}
          </p>
        )}

        {/* Related links */}
        {links.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {links.slice(0, 3).map((link) => (
              <Link
                key={link.href}
                href={link.href}
                {...(/^https?:\/\//.test(link.href) ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                className="inline-flex h-6 min-w-0 max-w-full items-center gap-1 overflow-hidden rounded-full bg-muted px-2.5 text-xs text-muted-foreground no-underline transition-colors hover:bg-muted-foreground/20 hover:text-primary"
              >
                <ArrowUpRight className="h-3 w-3 shrink-0" />
                <span className="truncate">{t.openLink}: {link.label}</span>
              </Link>
            ))}
          </div>
        )}

        {/* wraps instead of cutting the usage line off when the dock is narrow (N14) */}
        <MessageActions className="-ml-1 flex-wrap gap-0.5">
          {message.meta?.memory?.used?.length ? <MemoryChip memory={message.meta.memory} actorRole={actorRole} /> : null}
          <MessageCopyButton text={copyText} t={t} />
          <ReplyFeedback messageId={message.id} saved={message.meta?.feedback ?? null} t={t} />
          {usage && <MessageUsage usage={usage} steps={tools.length} context={message.meta?.contextMeta} />}
        </MessageActions>
      </div>
    </Message>
  );
}

type ReplyTextProps = {
  text: string;
  /** blocks with an inline anchor in the text ([[b2]]): drawn where their anchor is */
  anchorBlocks: UiBlock[];
  renderBlocks: (blocks: UiBlock[]) => React.ReactNode;
};

/** The answer as markdown; with anchors, split into text pieces with the anchored blocks between them. */
function ReplyText({ text, anchorBlocks, renderBlocks, typing = false }: ReplyTextProps & { typing?: boolean }) {
  const bubble = (markdown: string, key?: number) => (
    <ScrollHint key={key}>
      <MessageContent markdown className={REPLY_TEXT_CLASS}>
        {markdown}
      </MessageContent>
    </ScrollHint>
  );
  if (anchorBlocks.length === 0) return bubble(text);
  return (
    <>
      {replyParts(text, anchorBlocks, typing).map((part, index) =>
        part.kind === "text" ? bubble(part.text, index) : <Fragment key={part.block.id}>{renderBlocks([part.block])}</Fragment>,
      )}
    </>
  );
}

/** The reply that just arrived, revealed progressively and rendered as markdown at every step (an anchored block appears when its anchor is reached). */
function NewestReplyText(props: ReplyTextProps) {
  const { displayedText } = useTextStream({ textStream: props.text, mode: "typewriter", speed: 80 });
  return <ReplyText {...props} text={displayedText} typing />;
}

function MessageCopyButton({ text, t }: { text: string; t: ChatStrings }) {
  const [copied, setCopied] = useState(false);
  return (
    <MessageAction tooltip={copied ? t.copied : t.copy}>
      <button
        type="button"
        aria-label={t.copy}
        className={ACTION_BUTTON}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch { /* clipboard unavailable */ }
        }}
      >
        {copied ? <Check className="size-3.5 text-emerald-700" /> : <Copy className="size-3.5" />}
      </button>
    </MessageAction>
  );
}

/** 👍 / 👎 saved with the reply; pressing the chosen one again clears it. */
function ReplyFeedback({ messageId, saved, t }: { messageId: string; saved: MessageFeedback | null; t: ChatStrings }) {
  const [value, setValue] = useState<MessageFeedback | null>(saved);
  const choose = async (choice: MessageFeedback) => {
    const previous = value;
    const next = previous === choice ? null : choice;
    setValue(next);
    try {
      await saveFeedback(messageId, next);
    } catch {
      setValue(previous);
      toast.error(t.feedbackSaveFailed);
    }
  };
  const button = (choice: MessageFeedback, label: string, Icon: typeof ThumbsUp) => (
    <MessageAction tooltip={value === choice ? t.feedbackThanks : label}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={value === choice}
        className={cn(ACTION_BUTTON, value === choice && "text-bronze-dark")}
        onClick={() => void choose(choice)}
      >
        <Icon className={cn("size-3.5", value === choice && "fill-bronze-100")} />
      </button>
    </MessageAction>
  );
  return (
    <>
      {button("up", t.helpful, ThumbsUp)}
      {button("down", t.notHelpful, ThumbsDown)}
    </>
  );
}
