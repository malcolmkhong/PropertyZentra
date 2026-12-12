"use client";

/**
 * The GenUI blocks of one assistant reply, in reply order (`seq`), where the reply's photos,
 * listing card and tables used to be (GENUI-DESIGN.md §5.2). Used for stored replies (their
 * blocks, or the legacy adapter's read-only blocks for old replies) and for the live reply
 * (skeletons → content while the AI works).
 */
import type { ActorRole } from "@/lib/ai/assistants/types";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import { ACTION_CARD_COMPONENT, type UiBlock } from "@/lib/genui/types";
import { BlockRenderer } from "./block-renderer";
import type { BlockEventHandlers } from "./use-block-event";

/**
 * Blocks worth a place in the reply: errors are removed, an `action-card` block whose approval the
 * reply already shows as a confirmation card (from its steps, above the answer) is not repeated, and
 * an empty look-up is dropped when a later block of the reply has results.
 */
export function visibleBlocks(blocks: readonly UiBlock[], shownApprovalIds: ReadonlySet<string>): UiBlock[] {
  const kept = blocks
    .filter((block) => block.status !== "error")
    .filter((block) => !(block.component === ACTION_CARD_COMPONENT && block.owner.kind === "action" && shownApprovalIds.has(block.owner.ref)))
    .sort((a, b) => a.seq - b.seq);
  // a look-up that found nothing is left out once a later step of the reply found something (the
  // engine drops these for new replies; this keeps older stored replies the same)
  const found = (block: UiBlock) => block.status !== "empty" && block.status !== "loading" && !NOT_RESULTS.has(block.component);
  return kept.filter((block, index) => block.status !== "empty" || !kept.slice(index + 1).some(found));
}

/** Blocks that are not a look-up's result (they never stand in for a later found result). */
const NOT_RESULTS: ReadonlySet<string> = new Set([ACTION_CARD_COMPONENT, "follow-ups"]);

export function MessageBlocks({ blocks, shownApprovalIds, supersededIds, lang, role, isDesktop, readOnly, handlers }: {
  blocks: readonly UiBlock[];
  /** approvals the reply already shows as cards */
  shownApprovalIds: ReadonlySet<string>;
  /** blocks a later reply updated */
  supersededIds?: ReadonlySet<string>;
  lang: ChatLanguage;
  role: ActorRole;
  isDesktop: boolean;
  /** the reply is still being written */
  readOnly: boolean;
  handlers: BlockEventHandlers;
}) {
  const shown = visibleBlocks(blocks, shownApprovalIds);
  if (shown.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {shown.map((block) => (
        <BlockRenderer
          key={block.id}
          block={block}
          lang={lang}
          role={role}
          isDesktop={isDesktop}
          readOnly={readOnly}
          superseded={supersededIds?.has(block.id)}
          handlers={handlers}
        />
      ))}
    </div>
  );
}
