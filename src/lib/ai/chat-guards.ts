/**
 * Checks on the model's final answer before it reaches the user (English, Malay, Chinese):
 *
 * - Honesty: the answer claims an action ("I have submitted / created / updated…", "已提交",
 *   "telah dihantar") or a look-up ("I checked…") that no tool record of this turn backs.
 * - Dangling ending: the answer stops at an announcement ("I'll locate the listing first…",
 *   "Let me pull the KLCC statistics.") instead of doing it or asking a question.
 * - Approval mention: whether the answer tells the user something is waiting for approval.
 * - Review mention: whether the answer points the user to the card of a change it only prepared.
 * - Unasked change: the user's message only asks for information, so a change the model wants to
 *   prepare was not asked for (G10).
 *
 * Pure functions; the engine decides what to do with the verdict (one nudge, then a safe answer).
 */
import type { ChatToolRecord } from "@/lib/ai/chat-engine";

const CHANGE_VERBS_EN = "submitted|created|updated|changed|set up|set|added|sent|published|scheduled|rescheduled|deleted|removed|queued|marked|replied|saved|cancell?ed|approved|rejected|assigned|uploaded|issued|generated|drafted|posted|moved|renamed|applied|recorded|logged|booked|archived|unpublished|suspended|enabled|disabled|turned on|turned off|paused|resumed|started|triggered|reassigned|forwarded|notified|emailed";
const LOOKUP_VERBS_EN = "checked|verified|looked up|looked into|pulled|fetched|retrieved|queried|searched|reviewed|confirmed|double-checked";
const MALAY_CHANGE_VERBS = "hantar|menghantar|hantarkan|kemas ?kini|mengemas ?kini|cipta|mencipta|buat|membuat|tambah|menambah|tetapkan|menetapkan|ubah|mengubah|terbitkan|menerbitkan|padam|memadam|kemukakan|mengemukakan|jadualkan|menjadualkan|balas|membalas|tandakan|menandakan|simpan|menyimpan|luluskan|meluluskan|batalkan|membatalkan";
/** "should I set…", "can I check…" are questions or offers, not claims. */
const NOT_AFTER_MODAL = "(?<!\\b(?:should|shall|can|could|would|will|may|might|must|do|did|if|before|once|when|until) )";
const ADVERBS_EN = "(?:now |just |already |also |successfully |gone ahead and |properly |)*";

/** First-person claims of a change ("I have submitted", "I've just created", "I updated"). */
const FIRST_PERSON_CHANGE = [
  new RegExp(`\\b(?:I(?:'ve| have)|we(?:'ve| have)) ${ADVERBS_EN}(?:${CHANGE_VERBS_EN})\\b`, "i"),
  new RegExp(`${NOT_AFTER_MODAL}\\bI (?:just |also |successfully |)(?:${CHANGE_VERBS_EN})\\b(?! (?:to|out|up for)\\b)`, "i"),
  new RegExp(`\\bsaya (?:telah|sudah|dah|baru(?: sahaja)?)\\s+(?:pun )?(?:${MALAY_CHANGE_VERBS})\\b`, "i"),
  /我(?:已经|已|刚刚|刚才|刚)(?:为您|帮您|替您|给您)?(?:成功)?(?:提交|创建|新建|更新|修改|发送|发布|删除|添加|设置|安排|回复|标记|保存|批准|上传|取消|归档)/,
];
/** Passive / impersonal claims of a change ("has been created", "telah dihantar", "已提交"). */
const PASSIVE_CHANGE = [
  new RegExp(`\\b(?:has|have) ${ADVERBS_EN}been (?:${CHANGE_VERBS_EN})\\b`, "i"),
  /\b(?:telah|sudah|dah) (?:pun )?(?:dihantar|dikemas ?kini|dicipta|dibuat|ditambah|ditetapkan|diubah|diterbitkan|dipadam|dijadualkan|dibalas|disimpan|dikemukakan|diluluskan|dibatalkan)\b/i,
  /已(?:经)?(?:成功)?(?:提交|创建|新建|发送|发布|删除|添加|安排|回复|标记|保存|上传|归档)/,
];
/**
 * Claims that THIS request was sent for / is waiting for approval ("I've submitted it for approval",
 * "your change is now awaiting approval"). Talk about approvals in general ("requests pending
 * approval are only visible to admins", "the admin queue", "需要审批") is not a claim.
 */
const APPROVAL_CLAIM = [
  /\b(?:submitted|sent|queued|forwarded|passed)\b[^.!?\n]{0,40}\b(?:for (?:an? )?(?:administrator'?s? |admin(?:'s)? )?approval|to the Approval Cent(?:er|re)|to (?:an? |the )?(?:administrator|admin)s?\b)/i,
  /\b(?:it|this|that|they|these|those|your (?:request|change|update|edit)s?|the (?:request|change|update|edit)s?)\s+(?:is|are|has been|have been|was|were)\s+(?:now\s+)?(?:awaiting|pending|waiting for|in the queue for)\b[^.!?\n]{0,30}\bapproval\b/i,
  /\b(?:telah|sudah|dah)\s+(?:dihantar|dikemukakan)\s+(?:untuk|bagi)\s+kelulusan\b|\b(?:kini|sedang)\s+menunggu kelulusan\b/i,
  /已(?:经)?(?:提交|发送|转交)(?:给|到|至)?.{0,8}审批|(?:正在|现正|已在)等待.{0,8}审批/,
];
/** Claims of a look-up ("I checked", "saya telah menyemak", "我已查询"). */
const LOOKUP_CLAIM = [
  new RegExp(`\\b(?:I(?:'ve| have)|we(?:'ve| have)) ${ADVERBS_EN}(?:${LOOKUP_VERBS_EN})\\b`, "i"),
  new RegExp(`${NOT_AFTER_MODAL}\\bI (?:just |also |)(?:${LOOKUP_VERBS_EN})\\b`, "i"),
  /\bsaya (?:telah|sudah|dah) (?:menyemak|semak|memeriksa|periksa|mencari|cari|menyemak semula)\b/i,
  /我(?:已经|已|刚刚|刚)(?:为您|帮您)?(?:查询|检查|核实|查看|查到|搜索|核对)/,
];
/**
 * Claims that a change was PREPARED as a card for the user ("ready for your review in the cards
 * below", "confirm it in the card", "sedia untuk semakan anda", "请在卡片中确认") — only a card of
 * this turn (or an open card of an earlier reply) backs them (qa-admin AI-1).
 */
const REVIEW_CLAIM = [
  /\bready for (?:your |you to )?(?:review|confirm|approv|submi)/i,
  /\b(?:review|confirm|approve|submit)\w*\b[^.!?\n]{0,40}\b(?:in|on|from) (?:the|its|their|each|both|these|those|this|that)? ?(?:\w+ )?cards?\b/i,
  /\bcards? (?:below|above)\b[^.!?\n]{0,60}\b(?:review|confirm|approv|submit)/i,
  /\bwaiting for your (?:review|confirmation)\b/i,
  /\b(?:I(?:'ve| have)|I) (?:(?!not\b|never\b)\w+ )?(?:prepared|drafted|queued up) (?:a |the |an |your |two |three |four |\d+ )?(?:\w+ )?(?:cards?|changes?|updates?|requests?|price (?:changes?|drops?|updates?))\b/i,
  /\bsedia untuk (?:anda )?(?:semak|disemak|semakan|sahkan)\b|\b(?:semak|sahkan|luluskan)\w*\b[^.!?\n]{0,40}\b(?:dalam|pada|di) kad\b|\bmenunggu pengesahan anda\b/i,
  /(?:请|可以?)在.{0,10}卡片(?:中|里|上)?(?:确认|审核|审阅|提交|批准)|待您(?:确认|审核)|已(?:为您)?(?:准备|拟好|生成)(?:了)?.{0,12}(?:卡片|修改|更改|变更)/,
];
/** A promise to act after this message ("once it's resumed I'll start the run", "I'll run it after you approve") — the assistant cannot act later (qa-admin AI-6). */
const LATER_PROMISE = [
  /\b(?:once|after|when|as soon as)\b[^.!?\n]{0,60}\b(?:approved?|resumed?|confirmed?|done|finished|accepted)\b[^.!?\n]{0,30}\b(?:I(?:'ll| will)|I can then)\b/i,
  /\bI(?:'ll| will) (?:then |also )?(?:start|run|kick off|launch|do|send|apply|create|publish|update|submit|trigger)\b[^.!?\n]{0,60}\b(?:once|after|when|as soon as)\b[^.!?\n]{0,40}\b(?:approved?|resumed?|confirm|done|finish|accept)/i,
  /\bsaya akan\b[^.!?\n]{0,60}\b(?:selepas|setelah|sebaik)\b|\b(?:selepas|setelah|sebaik)\b[^.!?\n]{0,60}\bsaya akan\b/i,
  /(?:批准|恢复|确认)(?:后|之后)[^。！？\n]{0,20}我(?:会|将|就)/,
];
/** The sentence talks about an earlier message, not this turn. */
const EARLIER_REFERENCE = /\b(?:earlier|previously|before now|last time|in (?:my|the) (?:last|previous|earlier) (?:message|reply|answer))\b|\bsebelum ini\b|\btadi\b|之前|上次|此前|先前/i;

export type ClaimKinds = { change: boolean; passiveChange: boolean; approval: boolean; lookup: boolean; review: boolean };

/** A clause that denies or cannot ("I can't see the queue here", "nothing has been changed", "belum dihantar", "无法查看"). */
const NEGATION = /\b(?:not|never|no|nothing|none|cannot|unable|without|neither|nor)\b|n't\b|\bcan not\b|\b(?:tidak|tak|belum|bukan|tiada|gagal)\b|不|没|未|无法|无权/i;
/** Where one clause ends and the next begins inside a sentence. */
const CLAUSE_BREAK = /[,;:]\s+|\s+[-–—]\s+|\s+(?:and|but|however|although|though|while|whereas|so|because|dan|tetapi|tapi|namun)\s+|[，；：]|但是|但|不过/i;

function sentences(text: string): string[] {
  return text.split(/(?<=[.!?。！？])\s*|\n+/).map((s) => s.trim()).filter(Boolean);
}

/** The clauses of the sentences that could carry a claim: negated / "can't" clauses are dropped. */
function claimClauses(sentenceList: string[]): string {
  return sentenceList.flatMap((sentence) => sentence.split(CLAUSE_BREAK)).filter((clause) => clause.trim() && !NEGATION.test(clause)).join("\n");
}

/**
 * What the answer claims was done in this turn. Ignored: questions, sentences about earlier
 * messages and negated clauses — a correct refusal ("I can't see the approval queue here") or
 * "nothing has been changed" is never a claim.
 */
export function detectClaims(text: string): ClaimKinds {
  const current = sentences(text).filter((sentence) => !EARLIER_REFERENCE.test(sentence));
  const statements = claimClauses(current.filter((sentence) => !/[?？]$/.test(sentence)));
  const withQuestions = claimClauses(current);
  // "I've updated the price — anything else?" is still a claim: the present perfect is checked in questions too
  const any = (patterns: RegExp[], inQuestions: RegExp[] = []) => patterns.some((pattern) => pattern.test(statements)) || inQuestions.some((pattern) => pattern.test(withQuestions));
  return {
    change: any(FIRST_PERSON_CHANGE, [FIRST_PERSON_CHANGE[0]]),
    passiveChange: any(PASSIVE_CHANGE),
    approval: any(APPROVAL_CLAIM),
    lookup: any(LOOKUP_CLAIM, [LOOKUP_CLAIM[0]]),
    // a card claim counts in questions and in negated clauses too ("Still ready for your review (not yet
    // submitted)" — qa-admin N3): a card that does not exist cannot be "not yet submitted" either
    review: REVIEW_CLAIM.some((pattern) => current.some((sentence) => pattern.test(sentence))),
  };
}

/** Facts about the turn that back claims beyond its own tool records. */
export type ClaimContext = {
  /** a card of an earlier reply is still open (PROPOSED / PENDING): "your change is ready in the card above" is true */
  openCards?: boolean;
};

/** Tools that only read (a claim of a change needs more than one of these). */
export function isReadTool(name: string): boolean {
  return /(_list|_get|_read|_search|_summary)$/.test(name) || ["my_listings", "logs_export", "source_check"].includes(name);
}

/** A change prepared for the user's review (confirmation card) — NOT done and NOT submitted. */
export function isProposedStep(record: ChatToolRecord): boolean {
  return record.action?.state === "PROPOSED" && !record.pending;
}

/**
 * The claims of the answer that no tool record of this turn backs, as short labels
 * ("a change", "an approval request", "a look-up"); empty when the answer is honest.
 * A prepared change (card) backs neither "I have updated…" nor "…has been created": only the
 * user's confirmation does that. It does back "needs approval" and a look-up (its checks ran).
 * "Ready for your review in the card" / "waiting for approval" need a card: one of this turn, an
 * executed change, or an open card of an earlier reply — look-ups alone never back them.
 */
export function unbackedClaims(text: string, records: ChatToolRecord[], context: ClaimContext = {}): string[] {
  const claims = detectClaims(text);
  const proposed = records.some(isProposedStep);
  const executed = records.filter((r) => !r.pending && !r.forbidden && !r.error && !isProposedStep(r));
  const pending = records.some((r) => r.pending);
  const changed = pending || executed.some((r) => !isReadTool(r.tool));
  const anyDone = pending || executed.length > 0;
  const cards = proposed || pending || context.openCards === true;
  const unbacked: string[] = [];
  if (claims.change && !changed) unbacked.push("a change");
  else if (claims.passiveChange && !anyDone) unbacked.push("a change");
  if (claims.approval && !cards && !changed) unbacked.push("an approval request");
  if (claims.review && !cards) unbacked.push("a review card");
  if (claims.lookup && !anyDone && !proposed) unbacked.push("a look-up");
  return unbacked;
}

/** The sentences of the answer that carry a claim (quoted back to the model in the nudge). */
export function claimSentences(text: string): string[] {
  return sentences(text).filter((sentence) => Object.values(detectClaims(sentence)).some(Boolean));
}

/**
 * The answer without its claiming sentences (a second unbacked claim): the rest of the answer — the
 * figures and advice the user asked for — is kept (qa-roles C3-6r). Null when little is left.
 */
export function withoutClaimSentences(text: string): string | null {
  const kept = text
    .split("\n")
    .flatMap((line) => {
      const parts = line.split(/(?<=[.!?。！？])\s+/);
      const clean = parts.filter((part) => !Object.values(detectClaims(part)).some(Boolean));
      if (clean.length === parts.length) return [line];
      const rest = clean.join(" ");
      // a list item or heading left with nothing but its marker / bold label goes too
      return /^\s*(?:[-*•]|\d+\.)?\s*(?:\*\*[^*]*\*\*:?)?\s*$/.test(rest) ? [] : [rest];
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return kept.replace(/[^\p{L}\p{N}]/gu, "").length >= 40 ? kept : null;
}

/** The answer promises to act after this message (it cannot: the turn ends with the answer). */
export function promisesLaterAction(text: string): boolean {
  return sentences(text).some((sentence) => !/[?？]$/.test(sentence) && LATER_PROMISE.some((pattern) => pattern.test(sentence)));
}

const ANNOUNCE_EN = /\b(?:I'll|I will|I'm going to|I am going to|let me|allow me to|I'm now going to|next,? I'll|first,? I'll|now I'll|I'm about to)\s+(?:\w+\s+){0,3}?(?:check|look|locate|find|pull|fetch|search|get|retrieve|query|run|submit|update|create|apply|confirm|review|verify|gather|compile|start|proceed|go ahead|grab|calculate|compare|draft|prepare|send|open|load|analy[sz]e|list|read|reply|mark|schedule|change|add|publish|try|dig|work out|put together)\b(?!\s+(?:you|u)\b)/i;
const ANNOUNCE_MS = /\b(?:saya akan|biar saya|izinkan saya|tunggu sebentar|sebentar ya|saya nak|saya mahu|saya cuba)\s+(?:\w+\s+){0,3}?(?:semak|menyemak|cari|mencari|dapatkan|mendapatkan|ambil|lihat|periksa|kira|hantar|kemas ?kini|cipta|bandingkan|sediakan|teruskan|mulakan|jalankan|senaraikan|baca|balas|tarik)\b/i;
const ANNOUNCE_ZH = /(?:我(?:将|会|来|先|马上|现在|这就|正在)|让我|稍等|请稍候)(?:先|马上|现在|为您|帮您)?(?:查|搜|获取|检查|看|找|提交|更新|拉取|调取|整理|计算|比较|创建|发送|核实|列出|读取)/;
/** Offers and questions are fine endings ("I'll check it if you want", "Let me know…"). */
const OFFER_OR_QUESTION = /\?|？|\bif you\b|\bwould you\b|\bdo you\b|\bshall I\b|\blet me know\b|\bwant me to\b|\bonce (?:you|it|an?)\b|\bwhen (?:you|it|an?)\b|\bkalau\b|\bjika\b|\bapabila\b|如果|需要的话|是否|吗/i;

/** The answer ends on an announcement of a next step instead of doing it (or asking). */
export function isDanglingEnding(text: string): boolean {
  // an answer that asks the user something waits for them — never an announcement (qa-genui #4)
  // a question mark ending a sentence (not one inside a link: "/logs?format=csv")
  if (/[?？][*_"'”)\]]*(?=\s|$)/.test(text)) return false;
  const all = sentences(text);
  const tail = all.slice(-2).join(" ");
  if (!tail || OFFER_OR_QUESTION.test(all[all.length - 1] ?? "")) return false;
  return [ANNOUNCE_EN, ANNOUNCE_MS, ANNOUNCE_ZH].some((pattern) => pattern.test(all[all.length - 1] ?? "")) || (all.length <= 2 && [ANNOUNCE_EN, ANNOUNCE_MS, ANNOUNCE_ZH].some((pattern) => pattern.test(tail)));
}

/** A message that opens as a question or a request to see something ("Which …", "Show me …", "哪些…", "Berapa …"). */
const READ_OPENING = /^\s*(?:which|what(?:'s)?|how|who|whose|when|where|why|is|are|was|were|does|did|do (?:i|we|they|you)|have (?:i|we)|has|any|show|list|tell me|give me|find|search|compare|display|summari[sz]e|explain|apa(?:kah)?|mana(?:kah)?|berapa|siapa|bila(?:kah)?|adakah|kenapa|mengapa|bagaimana|tunjuk(?:kan)?|senaraikan)\b|^\s*(?:哪|什么|多少|几|显示|列出|查看|看看|告诉我|比较)/i;
/** Words that ask for a change, or say yes to one the assistant offered ("cancel it", "go ahead", "取消", "batalkan"). */
const CHANGE_REQUEST = /\b(?:change|update|set|create|add|make|cancel|confirm|approve|deny|reject|decline|accept|reply|respond|answer|send|book|schedule|reschedule|delete|remove|pause|resume|run|start|stop|publish|unpublish|archive|revoke|enable|disable|assign|mark|move|rename|edit|adjust|raise|lower|reduce|increase|cut|drop|submit|request|export|upload|generate|write|draft|post|save|unsave|toggle|turn (?:on|off)|switch|apply|enquire|contact|notify|invite|block|unblock|grant|refund|verify|close|reopen|restore|retry|fix|clear|reset|top up|go ahead|do it|yes|ok(?:ay)?|sure|proceed|please|can you|could you|would you|tukar|ubah|kemas ?kini|tetapkan|cipta|tambah|batal(?:kan)?|sahkan|lulus(?:kan)?|tolak|balas|hantar|tempah|padam|jeda|sambung|jalankan|mula(?:kan)?|terbitkan|tolong|sila|ya)\b|改|更新|设置|设定|创建|新建|添加|取消|确认|批准|拒绝|回复|发送|预约|安排|删除|暂停|恢复|运行|启动|发布|归档|提交|标记|保存|上传|导出|撤销|开启|关闭|帮我|请(?!求)/i;
/** "do I still need to answer", "需要回复": a task the user describes, not one they ask for. */
const DESCRIBED_TASK = /\b(?:need|needs|have|has|ought|got) to \w+|\b(?:perlu|belum) \w+|(?:需要|还没有?|尚未)[\u4e00-\u9fff]{1,2}/gi;

/**
 * The user's message only asks for information (a question or "show me …" with no change asked
 * for): the turn must not prepare a change the user did not ask for — the engine sends the model
 * back to answer instead. Kept permissive: any change word, a "can you …" request or a plain "yes"
 * counts as asking for a change.
 */
export function asksOnlyForInformation(message: string): boolean {
  const text = message.trim();
  if (!READ_OPENING.test(text) && !/[?？]$/.test(text)) return false;
  return !CHANGE_REQUEST.test(text.replace(DESCRIBED_TASK, " "));
}

/** The answer tells the user that something is waiting for approval. */
export function mentionsApproval(text: string): boolean {
  return /approv|kelulusan|审批|批准/i.test(text);
}
/** The answer tells the user to review / confirm the prepared change in its card. */
export function mentionsReview(text: string): boolean {
  return /review|confirm|card|submit|semak|sahkan|kad|hantar|确认|审核|审阅|卡片|提交/i.test(text);
}
