/**
 * Text the chat engine writes itself, never the model: the one-time nudges sent back to the model
 * (English — the model answers in the reply language anyway) and the user-facing fallbacks in the
 * reply language (en / ms / zh) — a partial answer built from the finished steps, the safe answer
 * that replaces an unbacked claim, the "waiting for approval" / "ready for your review" lines and
 * the friendly failure.
 */
import type { ChatLanguage } from "@/lib/ai/chat-language";
import type { ChatToolRecord } from "@/lib/ai/chat-engine";
import { clip, withoutIds } from "@/lib/ai/chat-protocol";
import { isProposedStep } from "@/lib/ai/chat-guards";
import { givesPriceOrLoanAdvice } from "@/lib/ai/chat-facts";

// --- nudges (to the model) ---------------------------------------------------------------

/** The claiming sentences, quoted (at most 3, each cut to 200 characters). */
const quoted = (sentences: string[]) => sentences.slice(0, 3).map((sentence) => `"${clip(sentence, 200)}"`).join(" ");

export function honestyNudge(claims: string[], preparedTitles: string[] = [], sentences: string[] = []): string {
  const noCard = claims.includes("a review card");
  return [
    `PLATFORM CHECK: your reply claims ${claims.join(" and ")}, but no tool call of this message backs it${sentences.length > 0 ? `: ${quoted(sentences)}` : ""}.`,
    ...(noCard ? [`There is NO card: no change was prepared, so the user has nothing to review or confirm.`] : []),
    ...(preparedTitles.length > 0
      ? [`${preparedTitles.map((title) => `"${title}"`).join(", ")} ${preparedTitles.length === 1 ? "was" : "were"} only PREPARED for the user's review — NOT done and NOT submitted; the user decides in the card.`]
      : []),
    `Either output the tool call now (one JSON object, nothing else), or send your answer again with ONLY those sentences rewritten so they claim nothing (keep every figure and all other content).`,
    `If none of your tools can do it, say so and name the page where a person does it — never promise to do it later.`,
  ].join(" ");
}

/** The answer promises an action after this message. */
export const LATER_PROMISE_NUDGE =
  "PLATFORM CHECK: your reply promises to act later (after an approval, a resume, a confirmation). You cannot: nothing runs after this message unless the user asks again. " +
  "If you can do it now, output the tool call. Otherwise send your answer again and tell the user what to ask for once it is approved (e.g. \"then ask me to start the run\").";

/** A superlative in the answer that the blocks of this message contradict. */
export function factsNudge(corrections: string[]): string {
  return `PLATFORM CHECK: your reply compares items wrongly — ${corrections.join(" ")} Send your answer again with the comparison corrected (keep everything else).`;
}

export function reviewNudge(titles: string[]): string {
  return [
    `PLATFORM CHECK: ${titles.map((title) => `"${title}"`).join(", ")} ${titles.length === 1 ? "was" : "were"} only PREPARED and shown to the user as a review card — NOT done and NOT submitted, but your reply does not say so.`,
    `Rewrite the reply for the user: tell them to review the change in its card here in the chat, and that nothing changes until they confirm it (or submit it for approval).`,
  ].join(" ");
}

export function approvalNudge(titles: string[]): string {
  return [
    `PLATFORM CHECK: ${titles.map((title) => `"${title}"`).join(", ")} ${titles.length === 1 ? "was" : "were"} only SUBMITTED FOR APPROVAL — NOT done yet, but your reply does not say so.`,
    `Rewrite the reply for the user: what was actually done, and what is waiting for approval in its card here in the chat (Approve / Deny is right there — do not send them to the Approval Center, never show ids). Never present a step waiting for approval as done.`,
  ].join(" ");
}

export const DANGLING_NUDGE =
  "PLATFORM CHECK: your reply only announces a next step, but you did not call a tool, so nothing happened and the user is waiting. " +
  "Do it now: output the tool call (one JSON object, nothing else). If you cannot act because the request is unclear, ask the user ONE specific clarifying question instead.";

export const INVALID_CALL_NUDGE =
  "PLATFORM CHECK: your tool call was not valid JSON, so it did not run. Send it again as ONE JSON object only: {\"intent\": \"lookup\", \"reason\": \"need_live_data\", \"thought\": \"…\", \"tool\": \"name\", \"args\": {…}}.";

export function toolPolicyNudge(problem: string): string {
  return `PLATFORM CHECK: this tool step did not pass the tool policy — ${problem} Use a valid intent/reason pair for this tool, or answer in plain text if no tool is needed. The call did not run.`;
}

export const UNASKED_CHANGE_NUDGE =
  "PLATFORM CHECK: the user's message only asks for information — it does not ask for this change, so it was NOT prepared and nothing happened. " +
  "Answer the question with the information you have (or look it up). If a change would help, offer it in one sentence; the user can ask for it.";

export const WRAP_UP_NUDGE =
  "Step or time limit reached for this message: do not call more tools. Now write your answer to the user's question from the TOOL_RESULTs above (the user has not seen an answer yet). " +
  "Add one short line only if something is waiting for approval, was refused or is ready for review.";

// --- user-facing fallbacks ---------------------------------------------------------------

const TEXT: Record<ChatLanguage, {
  partialIntro: string;
  partialOutro: string;
  doneHeading: string;
  notDone: string;
  stopped: string;
  stoppedNothing: string;
  awaiting: string;
  review: string;
  refused: string;
  failed: string;
  started: string;
  unavailable: string;
  /** added to an answer whose unbacked claims were taken out */
  nothingChanged: string;
  /** under answers with price comparisons, deal judgements or loan figures (G7) */
  adviceNote: string;
}> = {
  en: {
    partialIntro: "I couldn't finish writing the answer — the AI service did not respond in time.",
    partialOutro: "Ask me to continue and I'll pick up from here.",
    doneHeading: "Here is what I did in this message:",
    notDone: "I could not confirm that in this message, so I am not reporting it as done — nothing was changed or checked.",
    stopped: "Stopped — you stopped this answer.",
    stoppedNothing: "Stopped before anything was done — nothing was changed.",
    awaiting: "Waiting for approval — approve or deny it in its card here (not done yet)",
    review: "Ready for your review in its card here — nothing changes until you confirm it",
    refused: "Not allowed",
    failed: "Did not work",
    started: "Started in the background",
    unavailable: "Our AI assistant is taking a short break. This message didn't count — please try again in a few minutes.",
    nothingChanged: "Note: nothing was changed or prepared for review in this message.",
    adviceNote: "Price comparison from listing data — not a valuation or financial advice.",
  },
  ms: {
    partialIntro: "Saya tidak dapat menyiapkan jawapan — perkhidmatan AI tidak memberi respons tepat pada masanya.",
    partialOutro: "Minta saya teruskan dan saya akan sambung dari sini.",
    doneHeading: "Ini yang telah saya lakukan dalam mesej ini:",
    notDone: "Saya tidak dapat mengesahkannya dalam mesej ini, jadi saya tidak melaporkannya sebagai selesai — tiada apa-apa yang diubah atau disemak.",
    stopped: "Dihentikan — anda telah menghentikan jawapan ini.",
    stoppedNothing: "Dihentikan sebelum apa-apa dilakukan — tiada apa-apa yang diubah.",
    awaiting: "Menunggu kelulusan — luluskan atau tolak dalam kadnya di sini (belum dilakukan)",
    review: "Sedia untuk semakan anda dalam kadnya di sini — tiada apa-apa berubah sehingga anda mengesahkannya",
    refused: "Tidak dibenarkan",
    failed: "Tidak berjaya",
    started: "Dimulakan di latar belakang",
    unavailable: "Pembantu AI kami sedang berehat sebentar. Mesej ini tidak dikira — sila cuba lagi dalam beberapa minit.",
    nothingChanged: "Nota: tiada apa-apa diubah atau disediakan untuk semakan dalam mesej ini.",
    adviceNote: "Perbandingan harga daripada data penyenaraian — bukan penilaian atau nasihat kewangan.",
  },
  zh: {
    partialIntro: "我未能写完回答——AI 服务没有及时响应。",
    partialOutro: "请让我继续，我会从这里接着做。",
    doneHeading: "这条消息中我已完成的步骤：",
    notDone: "我无法在这条消息中确认该操作，因此不会把它报告为已完成——没有任何内容被修改或查询。",
    stopped: "已停止——您停止了这次回答。",
    stoppedNothing: "在执行任何操作之前已停止——没有任何内容被修改。",
    awaiting: "等待审批——请在此处的卡片中批准或拒绝（尚未执行）",
    review: "请在此处的卡片中审核——在您确认之前不会有任何更改",
    refused: "不允许",
    failed: "未成功",
    started: "已在后台开始",
    unavailable: "我们的 AI 助手正在短暂休息。这条消息不计入次数——请几分钟后再试。",
    nothingChanged: "注：这条消息中没有修改任何内容，也没有准备待确认的更改。",
    adviceNote: "价格比较基于房源数据——并非估价或财务建议。",
  },
};

/** One line per step of this turn: "- Search listings: Found 8 of 55 …" / "- Update listing: waiting for approval". */
function stepLines(records: ChatToolRecord[], language: ChatLanguage): string[] {
  return records.map((record) => `- **${record.title}**: ${stepOutcome(record, TEXT[language])}`);
}

function stepOutcome(record: ChatToolRecord, t: (typeof TEXT)[ChatLanguage]): string {
  if (record.pending) return t.awaiting;
  if (isProposedStep(record)) return t.review;
  if (record.forbidden) return `${t.refused} — ${clip(record.error ?? "", 200)}`;
  if (record.error) return `${t.failed} — ${clip(record.error, 200)}`;
  if (record.running) return `${t.started}${record.summary ? ` — ${clip(record.summary, 200)}` : ""}`;
  // the result's first line, as people read it (the full result with ids stays on the step record)
  return clip(withoutIds((record.summary ?? "").split("\n")[0]), 300);
}

/** The reply when the model stopped answering after some steps were finished. */
export function partialAnswer(records: ChatToolRecord[], language: ChatLanguage): string {
  const t = TEXT[language];
  return [t.partialIntro, "", t.doneHeading, ...stepLines(records, language), "", t.partialOutro].join("\n");
}

/** The reply that replaces an answer still claiming an action the tools do not show. */
export function notDoneAnswer(records: ChatToolRecord[], language: ChatLanguage): string {
  const t = TEXT[language];
  return records.length === 0 ? t.notDone : [t.notDone, "", t.doneHeading, ...stepLines(records, language)].join("\n");
}

/** The reply of a turn the user stopped: what was done before the stop (the steps of this message). */
export function stoppedAnswer(records: ChatToolRecord[], language: ChatLanguage): string {
  const t = TEXT[language];
  return records.length === 0 ? t.stoppedNothing : [t.stopped, "", t.doneHeading, ...stepLines(records, language)].join("\n");
}

/** Added to an answer that forgot to say which steps are waiting for approval. */
export function awaitingApprovalLines(pending: ChatToolRecord[], language: ChatLanguage): string {
  return [`**${TEXT[language].awaiting}:**`, ...pending.map((record) => `- ${record.title}`)].join("\n");
}

/** Added to an answer that forgot to point the user to the cards of the changes it prepared. */
export function reviewLines(proposed: ChatToolRecord[], language: ChatLanguage): string {
  return [`**${TEXT[language].review}:**`, ...proposed.map((record) => `- ${record.title}`)].join("\n");
}

/** Friendly failure when the AI provider failed and nothing could be done (SMALL-GAPS G14): no technical text, the message is not counted. */
export function unavailableMessage(language: ChatLanguage): string {
  return TEXT[language].unavailable;
}

/** An answer kept without its unbacked claims, with one short note (never replaced by a status report). */
export function trimmedAnswer(text: string, language: ChatLanguage): string {
  return `${text}\n\n_${TEXT[language].nothingChanged}_`;
}

/** The answer with the short "not a valuation or financial advice" note when it judges prices or gives loan figures (G7). */
export function withAdviceNote(text: string, records: ChatToolRecord[], language: ChatLanguage): string {
  const note = TEXT[language].adviceNote;
  const lookedUp = records.some((record) => !record.error && !record.forbidden && !record.action && record.tool !== "ui_show");
  return text.includes(note) || !givesPriceOrLoanAdvice(text, lookedUp) ? text : `${text}\n\n_${note}_`;
}