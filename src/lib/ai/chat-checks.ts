/**
 * The checks of a model answer before it reaches the user (split from chat-engine.ts). Each check
 * sends the answer back to the model ONCE with a specific nudge; a second failure never replaces a
 * real answer with a status report (qa-roles C3-6r) — the claiming sentences are taken out and one
 * short note is added, and only an answer with nothing else left becomes the "not done" text.
 *
 *   honesty      a change / look-up / review card / approval the tool records do not back
 *                (a card needs a card of this turn or an open card of an earlier reply — AI-1)
 *   approval     a step waiting for approval presented as done
 *   review       a prepared change presented as done
 *   promise      "once it's approved I'll start the run" — nothing runs after the answer (AI-6)
 *   facts        a superlative the blocks of this message contradict (chat-facts.ts)
 *   dangling     the answer only announces a next step (never when it asks the user something)
 */
import type { ChatLanguage } from "@/lib/ai/chat-language";
import type { ChatToolRecord, ChatTurnCheck } from "@/lib/ai/chat-engine";
import type { UiBlock } from "@/lib/genui/types";
import { claimSentences, isDanglingEnding, isProposedStep, mentionsApproval, mentionsReview, promisesLaterAction, unbackedClaims, withoutClaimSentences } from "@/lib/ai/chat-guards";
import { wrongSuperlatives } from "@/lib/ai/chat-facts";
import { DANGLING_NUDGE, LATER_PROMISE_NUDGE, approvalNudge, factsNudge, honestyNudge, notDoneAnswer, reviewNudge, trimmedAnswer } from "@/lib/ai/chat-replies";

/** Which checks already sent their one nudge this turn. */
export type AnswerNudges = { honesty: boolean; approval: boolean; review: boolean; promise: boolean; facts: boolean; dangling: boolean };

export function freshNudges(): AnswerNudges {
  return { honesty: false, approval: false, review: false, promise: false, facts: false, dangling: false };
}

export type AnswerContext = {
  /** every step record of the turn */
  tools: ChatToolRecord[];
  /** the records the honesty guard weighs (showing a block is neither a look-up nor a change) */
  guarded: ChatToolRecord[];
  /** a card of an earlier reply is still open */
  openCards: boolean;
  /** the turn's blocks so far (superlatives are checked against them) */
  blocks: readonly Pick<UiBlock, "component" | "props">[];
  language: ChatLanguage;
};

export type AnswerVerdict =
  | { kind: "nudge"; check: ChatTurnCheck; nudge: string }
  | { kind: "deliver"; text: string; check?: ChatTurnCheck };

/** The answer kept without its unbacked claims, or the "not done" text when nothing else is left. */
function withoutClaims(text: string, context: AnswerContext): AnswerVerdict {
  const kept = withoutClaimSentences(text);
  return kept ? { kind: "deliver", text: trimmedAnswer(kept, context.language), check: "honesty_trimmed" } : { kind: "deliver", text: notDoneAnswer(context.tools, context.language), check: "honesty_replaced" };
}

/** One check after the other; the first that fails nudges (once), else the answer is delivered. */
export function checkAnswer(text: string, context: AnswerContext, nudged: AnswerNudges): AnswerVerdict {
  const { tools } = context;
  const claims = unbackedClaims(text, context.guarded, { openCards: context.openCards });
  if (claims.length > 0) {
    if (nudged.honesty) return withoutClaims(text, context);
    nudged.honesty = true;
    return { kind: "nudge", check: "honesty_nudge", nudge: honestyNudge(claims, tools.filter(isProposedStep).map((t) => t.title), claimSentences(text)) };
  }
  const pending = tools.filter((t) => t.pending);
  if (!nudged.approval && pending.length > 0 && !mentionsApproval(text)) {
    nudged.approval = true;
    return { kind: "nudge", check: "approval_nudge", nudge: approvalNudge(pending.map((t) => t.title)) };
  }
  const proposed = tools.filter(isProposedStep);
  if (!nudged.review && proposed.length > 0 && !mentionsReview(text)) {
    nudged.review = true;
    return { kind: "nudge", check: "review_nudge", nudge: reviewNudge(proposed.map((t) => t.title)) };
  }
  if (!nudged.promise && promisesLaterAction(text)) {
    nudged.promise = true;
    return { kind: "nudge", check: "promise_nudge", nudge: LATER_PROMISE_NUDGE };
  }
  if (!nudged.facts) {
    const corrections = wrongSuperlatives(text, context.blocks);
    if (corrections.length > 0) {
      nudged.facts = true;
      return { kind: "nudge", check: "facts_nudge", nudge: factsNudge(corrections) };
    }
  }
  if (!nudged.dangling && isDanglingEnding(text)) {
    nudged.dangling = true;
    return { kind: "nudge", check: "dangling_nudge", nudge: DANGLING_NUDGE };
  }
  return { kind: "deliver", text };
}

/** The wrap-up answer (step or time limit): its unbacked claims are taken out, never the answer. */
export function checkWrapUp(text: string, context: AnswerContext): AnswerVerdict {
  return unbackedClaims(text, context.guarded, { openCards: context.openCards }).length > 0 ? withoutClaims(text, context) : { kind: "deliver", text };
}
