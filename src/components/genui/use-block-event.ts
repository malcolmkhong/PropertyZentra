"use client";

/**
 * Runs a block's actions (GENUI-DESIGN.md §3.7) for its view: `navigate` and `site` in the browser,
 * `prompt` as a normal chat message with block context, `state` locally (optimistic) and — when
 * persisted — on the server, `rerun` / `propose` through POST /api/ai/chat/blocks/[id]/events.
 * Server answers update the dock's block copy; a 409 brings the server's current block back.
 */
import { useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { genuiStrings } from "@/lib/genui/i18n";
import { apiJson } from "@/lib/core/api-client";
import type { ActionProposal } from "@/lib/ai/assistants/types";
import { fillText, type ChatLanguage } from "@/lib/chat/chat-i18n";
import { componentSpec } from "@/lib/genui/registry";
import type { BlockActionOutcome, BlockEventErrorCode, BlockTurnContext, UiBlock } from "@/lib/genui/types";
import { postBlockEvent } from "@/components/chat/assistant-api";

/** What the dock provides to block actions (blocks are kept by the dock, not by the views). */
export type BlockEventHandlers = {
  lang: ChatLanguage;
  /** keeps changed blocks; `force` ignores rev (rollback, conflict); `addedAfter`: new blocks join that block's reply */
  updateBlocks(blocks: readonly UiBlock[], options?: { force?: boolean; addedAfter?: string }): void;
  /** sends a chat message from a block (`prompt`): a normal, charged turn; false when it could not be sent now */
  sendPrompt(text: string, context: BlockTurnContext): Promise<boolean>;
  /** a `propose` action prepared a confirmation card */
  onProposal?(action: ActionProposal): void;
};

const failure = (code: BlockEventErrorCode, error = ""): BlockActionOutcome => ({ ok: false, code, error });

/** Errors a form shows next to its fields itself (the gate's reason, invalid values): no toast for them. */
const INLINE_ERRORS: readonly BlockEventErrorCode[] = ["tool_error", "invalid_payload"];

/** One short notice for a failed server action: "too many clicks" (429) or "did not work" (the block is back to the server's copy). */
function notifyFailure(outcome: BlockActionOutcome, lang: ChatLanguage) {
  if (outcome.ok || INLINE_ERRORS.includes(outcome.code)) return;
  const strings = genuiStrings(lang);
  toast.error(outcome.code === "rate_limited" ? strings.rateLimited : strings.actionFailed);
}

/** Payload values as template text: "Compare {slugs}" → "Compare a, b". */
function templateValues(payload: Record<string, unknown> | undefined): Record<string, string | number> {
  const values: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(payload ?? {})) {
    if (typeof value === "string" || typeof value === "number") values[key] = value;
    else if (Array.isArray(value)) values[key] = value.filter((item) => typeof item === "string" || typeof item === "number").join(", ");
  }
  return values;
}

/**
 * @param readOnly legacy block or a reply still being written: only client-side actions run
 * @returns `onAction` for the view (it awaits the outcome for its own busy state and inline errors)
 */
export function useBlockEvent(block: UiBlock, readOnly: boolean, handlers: BlockEventHandlers) {
  const router = useRouter();
  const { lang, updateBlocks, sendPrompt, onProposal } = handlers;
  /**
   * The newest copy of the block this hook knows: a view that runs two actions in a row (propose,
   * then save the card id in its state) sends the second with the rev the first one returned.
   */
  const latest = useRef(block);
  useEffect(() => {
    if (block.id !== latest.current.id || block.rev >= latest.current.rev) latest.current = block;
  }, [block]);
  const keep = useCallback((changed: UiBlock | undefined) => {
    if (changed && changed.id === latest.current.id && changed.rev >= latest.current.rev) latest.current = changed;
  }, []);

  const onAction = useCallback(async (name: string, payload?: Record<string, unknown>): Promise<BlockActionOutcome> => {
    const block = latest.current;
    const action = componentSpec(block.component)?.actions[name];
    if (!action) return failure("invalid_action");
    const serverAllowed = !readOnly && !block.legacy;

    switch (action.kind) {
      case "navigate": {
        const href = typeof payload?.href === "string" ? payload.href : "";
        if (!href) return failure("invalid_payload");
        if (/^https?:\/\//.test(href)) window.open(href, "_blank", "noopener,noreferrer");
        else router.push(href);
        return { ok: true };
      }
      case "site": {
        // the site's own user action (❤ save, ⇄ compare): same API and body as the website card
        try {
          const method = typeof payload?.method === "string" ? payload.method : "POST";
          await apiJson(action.api, { method, ...(payload?.body !== undefined ? { body: JSON.stringify(payload.body) } : {}) });
          return { ok: true };
        } catch (error) {
          return failure("tool_error", error instanceof Error ? error.message : "");
        }
      }
      case "prompt": {
        if (!serverAllowed) return failure("forbidden");
        const sent = await sendPrompt(fillText(action.template[lang], templateValues(payload)), { blockId: block.id, action: name, ...(payload ? { payload } : {}) });
        return sent ? { ok: true } : failure("rate_limited");
      }
      case "state": {
        const optimistic: UiBlock = { ...block, state: { ...(block.state as Record<string, unknown> | null | undefined), ...payload } };
        updateBlocks([optimistic], { force: true });
        keep(optimistic);
        if (!action.persist || !serverAllowed) return { ok: true, block: optimistic };
        const outcome = await postBlockEvent(block.id, { action: name, payload, baseRev: block.rev });
        // saved → the server's block (rev + 1); a conflict → its current block; any other failure → back to before
        updateBlocks([outcome.block ?? block], { force: true });
        latest.current = outcome.block ?? block;
        notifyFailure(outcome, lang);
        return outcome;
      }
      case "rerun":
      case "propose": {
        if (!serverAllowed) return failure("forbidden");
        const outcome = await postBlockEvent(block.id, { action: name, payload, baseRev: block.rev });
        keep(outcome.block);
        if (outcome.ok) {
          updateBlocks([outcome.block ?? block, ...(outcome.created ?? [])], { addedAfter: outcome.created?.length ? block.id : undefined });
          if (outcome.action) onProposal?.(outcome.action);
        } else if (outcome.block) updateBlocks([outcome.block], { force: true });
        notifyFailure(outcome, lang);
        return outcome;
      }
    }
  }, [readOnly, lang, updateBlocks, sendPrompt, onProposal, router, keep]);

  return { onAction };
}
