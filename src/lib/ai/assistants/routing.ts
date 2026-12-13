/**
 * Assistant routing — pure and client-safe (the dock calls it in the browser, the server re-checks):
 *
 * - which assistant a page gets (`assistantForPath`, DESIGN B3 + owner decision 2),
 * - who may open an assistant (`assistantAccess`, the server's real check),
 * - which assistant an account's old chats belong to (`homeAssistantFor`, the backfill rule),
 * - Auto model routing (`routeAutoModel`, owner decision 5): fast model for simple look-ups,
 *   strong model for write / multi-step / analysis requests — deterministic, with the reasons kept.
 */
import type { AssistantKey, AssistantUser, AutoRouteReason, ModelRef, ModelTier } from "./types";

// ---------------------------------------------------------------- pages → assistant

/** Pages that never show an assistant (sign-in flow). */
const NO_ASSISTANT_PATHS = ["/login", "/register", "/api"];

function underPath(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function isApprovedAgent(user: AssistantUser, agentStatusUnknownIsApproved: boolean): boolean {
  if (user.role !== "AGENT") return false;
  if (user.agentStatus === undefined || user.agentStatus === null) return agentStatusUnknownIsApproved;
  return user.agentStatus === "APPROVED";
}

/**
 * The assistant a page offers: /admin → Console (admins), /agent → Agent (approved agents), sign-in
 * pages → none, everything else (public pages, /account) → PropertyZentra for any signed-in user.
 * On the client the session has no agentStatus; an unknown status counts as approved because the
 * agent layout already redirects other agents and the server checks with `assistantAccess`.
 */
export function assistantForPath(pathname: string, user: AssistantUser | null): AssistantKey | null {
  if (!user || user.status === "SUSPENDED") return null;
  const path = pathname.split(/[?#]/)[0] || "/";
  if (NO_ASSISTANT_PATHS.some((prefix) => underPath(path, prefix))) return null;
  if (underPath(path, "/admin")) return user.role === "ADMIN" ? "ADMIN" : null;
  if (underPath(path, "/agent")) return isApprovedAgent(user, true) ? "AGENT" : null;
  return "MEMBER";
}

export type AssistantAccessDenial = "suspended" | "not_admin" | "not_approved_agent";

/** null = the account may use this assistant; otherwise why not (the server answers 403). */
export function assistantAccess(user: AssistantUser, key: AssistantKey): AssistantAccessDenial | null {
  if (user.status === "SUSPENDED") return "suspended";
  if (key === "ADMIN") return user.role === "ADMIN" ? null : "not_admin";
  if (key === "AGENT") return isApprovedAgent(user, false) ? null : "not_approved_agent";
  return null;
}

export function canUseAssistant(user: AssistantUser, key: AssistantKey): boolean {
  return assistantAccess(user, key) === null;
}

/** The assistant of the account's own portal: admins → ADMIN, approved agents → AGENT, everyone else → MEMBER. */
export function homeAssistantFor(user: AssistantUser): AssistantKey {
  if (user.role === "ADMIN") return "ADMIN";
  return isApprovedAgent(user, false) ? "AGENT" : "MEMBER";
}

// ---------------------------------------------------------------- Auto model routing

/** Verbs of a change (en / ms / zh). A request only when used as a command — see isWriteRequest. */
const WRITE_VERBS_EN = String.raw`update|change|edit|modify|set|create|add|make|delete|remove|publish|unpublish|archive|approve|reject|deny|cancel|withdraw|reschedule|schedule|book|reply|respond|send|draft|write|compose|submit|apply|suspend|revoke|pause|resume|enable|disable|turn (?:on|off)|switch (?:on|off)|mark|assign|reassign|import|upload|lower|raise|reduce|increase|issue|grant|rename|move|run|start|trigger|post|list (?:my|a|the|this) (?:property|unit|house|condo)`;
const WRITE_VERBS_MS = String.raw`kemas ?kini(?:kan)?|ubah(?:kan)?|tukar(?:kan)?|cipta(?:kan)?|tambah(?:kan)?|padam(?:kan)?|buang(?:kan)?|terbitkan|luluskan|tolak|batalkan|batal|balas|hantar(?:kan)?|draf(?:kan)?|tuliskan|tulis|mohon|gantung(?:kan)?|jeda(?:kan)?|tempah|tetapkan|jadualkan|tandakan|turunkan|naikkan|kurangkan`;
const WRITE_VERBS_ZH = "修改|更改|更新|编辑|创建|新建|添加|删除|移除|发布|批准|拒绝|取消|撤回|预约|回复|发送|起草|撰写|写一|提交|申请|暂停|恢复|启用|停用|降价|提价|调整|设置|改成|改为|标记|运行|撤销";
/** Polite / modal openers before a command ("please", "can you", "I want to", "tolong", "请帮我"). */
const COMMAND_OPENER_EN = String.raw`(?:(?:please|pls|kindly|now|also|and|then|ok(?:ay)?|first|next|go ahead and|just)\s+)*(?:(?:can|could|would|will) you\s+(?:please\s+)?|(?:i|we)\s+(?:want|need|would like|'d like|wish)\s+(?:you\s+)?to\s+|help me\s+(?:to\s+)?|let'?s\s+|i'?d like to\s+)?`;
const COMMAND_OPENER_MS = String.raw`(?:(?:tolong|sila|boleh(?: tak)?|minta|mohon|saya (?:nak|mahu|ingin|hendak)|nak|juga|lepas tu|kemudian|dan)\s+)*`;
const WRITE_COMMAND_EN = new RegExp(String.raw`^${COMMAND_OPENER_EN}(?:${WRITE_VERBS_EN})\b`, "i");
const WRITE_COMMAND_MS = new RegExp(String.raw`^${COMMAND_OPENER_MS}(?:${WRITE_VERBS_MS})\b`, "i");
/** Chinese command: an opener (请 / 帮我 / 我想 / 把…) or the verb itself first ("取消我的预约", "帮我把价格改成70万"). */
const WRITE_COMMAND_ZH = new RegExp(`^(?:请|麻烦|能不能|能否|可以|可否|我想|我要|我需要|我希望|你)*(?:帮我|替我|给我|帮忙)?(?:(?:把|将).{0,30}?)?(?:${WRITE_VERBS_ZH})`);
/** A Chinese clause asking about a state ("回复了吗", "有没有取消", "是否已更新"), not for a change. */
const STATUS_QUESTION_ZH = /了吗|吗[？?]?$|了没|有没有|是否|是不是/;

/** Look-ups as their own clause ("list…", "what is…", "berapa…", "多少…"): several of them make a multi-part question. */
const LOOKUP_CLAUSE_EN = new RegExp(String.raw`^${COMMAND_OPENER_EN}(?:list|show|tell|give|find|get|fetch|check|look up|search|pull|compare|count|summari[sz]e|name|calculate|what|what's|which|who|whose|when|where|how|is there|are there|is|are|does|do|did|has|have|was|were)\b`, "i");
const LOOKUP_CLAUSE_MS = new RegExp(String.raw`^${COMMAND_OPENER_MS}(?:senaraikan|tunjukkan|beritahu|berikan|cari|carikan|semak|bandingkan|kira|apa|apakah|berapa|bila|bilakah|siapa|mana|di mana|bagaimana|adakah|ada tak)\b`, "i");
const LOOKUP_CLAUSE_ZH = /^(?:请|帮我|给我)?(?:列出|显示|告诉|查|搜索|比较|对比|计算)|哪|什么|多少|几|谁|何时|有没有|是否|吗/;

/** Clauses of a message: sentences, then commas / semicolons (not inside numbers like 700,000) and "and / dan / 和". */
function clausesOf(text: string): string[] {
  return text
    .split(/[.!?。！？\n]+|[,;，；、](?!\d)|\s+(?:and|dan|then|kemudian)\s+|以及|并且|然后|还有/i)
    .map((clause) => clause.trim().replace(/^(?:and|also|then|dan|juga|lagi|和|还)\s+/i, ""))
    .filter((clause) => clause.length > 1);
}

/** A clause that asks for a change (a command), not a question about one ("Did the agent reply…?"). */
function isWriteClause(clause: string): boolean {
  if (WRITE_COMMAND_EN.test(clause) || WRITE_COMMAND_MS.test(clause)) return true;
  return WRITE_COMMAND_ZH.test(clause) && !STATUS_QUESTION_ZH.test(clause);
}

function isLookupClause(clause: string): boolean {
  return LOOKUP_CLAUSE_EN.test(clause) || LOOKUP_CLAUSE_MS.test(clause) || LOOKUP_CLAUSE_ZH.test(clause);
}

/** Asks for reasoning rather than a look-up. */
const ANALYSIS_PATTERN = new RegExp(
  [
    String.raw`\b(analy[sz]e|analysis|compare|comparison|versus|vs\.?|why|explain|recommend|recommendation|suggest|advise|should i|which is better|better to|worth|forecast|predict|projection|trend|outlook|evaluate|assess|pros and cons|strategy|calculate|estimate|afford|return on|breakdown|summari[sz]e|insight)\b`,
    String.raw`\b(analisis|banding|bandingkan|kenapa|mengapa|terangkan|cadang|cadangan|nasihat|patut|ramal|unjuran|trend|kira|anggar|mampu|ringkaskan|rumuskan)\b`,
    "分析|比较|对比|为什么|解释|推荐|建议|应该|值得|预测|趋势|前景|评估|优缺点|策略|计算|估算|负担|回报|总结|概括",
  ].join("|"),
  "i",
);

/** Chains several tasks in one message. */
const MULTI_STEP_PATTERN = new RegExp(
  [
    String.raw`\b(and then|then|after that|afterwards|step by step|for each|one by one)\b`,
    String.raw`\b(kemudian|selepas itu|lepas itu|lepas tu|satu per satu|setiap satu)\b`,
    "然后|之后|接着|逐个|每个|每一个",
  ].join("|"),
  "i",
);

/** Short replies that continue the previous request ("yes", "do it", "继续"). */
const FOLLOW_UP_PATTERN = /^(yes|yeah|yep|ok(ay)?|sure|go ahead|do it|proceed|continue|confirm(ed)?|that one|the (first|second|third|last) one|ya|boleh|teruskan|sambung|好|好的|是|是的|继续|可以|确认|对)\b|^(好|好的|是的|继续|可以|确认)/i;

/** Above this length a message is treated as a complex request. */
const LONG_MESSAGE_CHARS = 400;
/** CJK text carries more per character. */
const LONG_MESSAGE_CJK_CHARS = 150;
const FOLLOW_UP_MAX_CHARS = 40;

function countMatches(text: string, pattern: RegExp): number {
  return text.match(new RegExp(pattern.source, `${pattern.flags.replace("g", "")}g`))?.length ?? 0;
}

function isLongMessage(text: string): boolean {
  const cjk = countMatches(text, /[\u3400-\u9fff]/);
  return cjk > 0 ? cjk >= LONG_MESSAGE_CJK_CHARS || text.length >= LONG_MESSAGE_CHARS : text.length >= LONG_MESSAGE_CHARS;
}

/** Parts that need their own look-up or change: three or more make a multi-part request. */
const MULTI_PART_MIN = 3;

/** Several tasks: a numbered / bulleted list, three or more questions or look-up / change clauses, or chaining words. */
function isMultiStep(text: string, clauses: string[]): boolean {
  const questions = countMatches(text, /[?？]/);
  const listItems = countMatches(text, /^\s*(?:[-*•]|\d+[.)])\s+/m);
  const parts = clauses.filter((clause) => isWriteClause(clause) || isLookupClause(clause)).length;
  return questions >= MULTI_PART_MIN || listItems >= 2 || parts >= MULTI_PART_MIN || MULTI_STEP_PATTERN.test(text);
}

export type QuestionClass = { tier: ModelTier; reasons: AutoRouteReason[] };

/**
 * Classify one user message for Auto. `previousTier` is the tier Auto used for the previous reply
 * of this chat: a short follow-up ("yes, do it") stays on the strong model so a write flow is not
 * finished by a weaker model.
 */
export function classifyQuestion(message: string, previousTier?: ModelTier | null): QuestionClass {
  const text = message.trim();
  const reasons: AutoRouteReason[] = [];
  const clauses = clausesOf(text);
  if (clauses.some(isWriteClause)) reasons.push("write_request");
  if (isMultiStep(text, clauses)) reasons.push("multi_step");
  if (ANALYSIS_PATTERN.test(text)) reasons.push("analysis");
  if (isLongMessage(text)) reasons.push("long_message");
  if (reasons.length === 0 && previousTier === "strong" && text.length <= FOLLOW_UP_MAX_CHARS && FOLLOW_UP_PATTERN.test(text)) {
    reasons.push("follow_up_of_strong");
  }
  return reasons.length > 0 ? { tier: "strong", reasons } : { tier: "fast", reasons: ["simple_lookup"] };
}

export type AutoCandidate = { ref: ModelRef; tier: ModelTier };
export type AutoRoute = { model: ModelRef; tier: ModelTier; reasons: AutoRouteReason[] };

/**
 * Pick the model for one message under Auto: the first allowed model (profile order) of the tier the
 * question needs; when the assistant has models of one tier only, the first of them. Returns null
 * when there are no candidates.
 */
export function routeAutoModel(message: string, candidates: AutoCandidate[], previousTier?: ModelTier | null): AutoRoute | null {
  if (candidates.length === 0) return null;
  const wanted = classifyQuestion(message, previousTier);
  const match = candidates.find((candidate) => candidate.tier === wanted.tier);
  if (match) return { model: match.ref, tier: match.tier, reasons: wanted.reasons };
  const [first] = candidates;
  return { model: first.ref, tier: first.tier, reasons: [...wanted.reasons, "only_one_tier"] };
}
