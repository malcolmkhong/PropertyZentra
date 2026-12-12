/**
 * The heading of a confirmation card. A tool that does several things has a permission-style title
 * ("Create / pause my alerts", "Create / update lead"); the card names the one thing this change
 * does instead, read from its preview: a price alert created / paused / resumed / re-priced, saved
 * search emails on / off, a record created or updated. Other titles stay as the server wrote them.
 * Pure (no React): the action-card spec's fallback uses it too.
 */
import type { ActionProposal } from "@/lib/ai/assistants/types";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";

type AlertMove = "create" | "pause" | "resume" | "setPrice" | "emailsOn" | "emailsOff";

const ALERT_TITLES: Record<ChatLanguage, Record<AlertMove, string>> = {
  en: { create: "Create price alert", pause: "Pause price alert", resume: "Resume price alert", setPrice: "Change alert target price", emailsOn: "Turn on saved-search emails", emailsOff: "Turn off saved-search emails" },
  zh: { create: "创建价格提醒", pause: "暂停价格提醒", resume: "恢复价格提醒", setPrice: "修改提醒目标价", emailsOn: "开启已保存搜索的邮件提醒", emailsOff: "关闭已保存搜索的邮件提醒" },
  ms: { create: "Cipta amaran harga", pause: "Jeda amaran harga", resume: "Sambung amaran harga", setPrice: "Tukar harga sasaran amaran", emailsOn: "Hidupkan e-mel carian tersimpan", emailsOff: "Matikan e-mel carian tersimpan" },
};

const YES = new Set(["yes", "true", "on", "active"]);
const isYes = (value: string | null) => value !== null && YES.has(value.trim().toLowerCase());

/** What an alert_write preview does: pause / resume (`active`), a new target (`targetPrice` with a before), emails (`alertsEnabled`), else a new alert. */
function alertMove(proposal: ActionProposal): AlertMove {
  const changes = proposal.preview.changes;
  const field = (name: string) => changes.find((change) => change.field === name);
  const active = field("active");
  if (active) return isYes(active.after) ? "resume" : "pause";
  const emails = field("alertsEnabled") ?? field("enabled");
  if (emails) return isYes(emails.after) ? "emailsOn" : "emailsOff";
  if (field("targetPrice")?.before != null) return "setPrice";
  return "create";
}

/** "Create / update lead" (or "Create / configure workflow"): create when nothing existed before, else the second verb. */
const CREATE_OR_CHANGE = /^Create \/ (update|configure) (.+)$/i;

export function actionCardTitle(proposal: ActionProposal, lang: ChatLanguage): string {
  if (proposal.tool === "alert_write") return ALERT_TITLES[lang][alertMove(proposal)];
  const generic = CREATE_OR_CHANGE.exec(proposal.title);
  if (generic) {
    const creates = proposal.preview.changes.length > 0 && proposal.preview.changes.every((change) => change.before === null);
    const verb = creates ? "Create" : `${generic[1][0].toUpperCase()}${generic[1].slice(1).toLowerCase()}`;
    return `${verb} ${generic[2]}`;
  }
  return proposal.title;
}
