/**
 * GenUI chrome strings (block renderer, Expand, skeletons, block buttons) in the three dock
 * languages. Kept out of chat-i18n.ts (near its size limit). Placeholders "{n}" are filled with
 * fillText from "@/lib/chat/chat-i18n". Tool-produced labels stay as the tools write them.
 */
import type { ChatLanguage } from "@/lib/chat/chat-i18n";

export type GenUiStrings = {
  expand: string;
  close: string;
  /** an earlier reply's block that a later reply updated (`supersedes`) */
  updatedBelow: string;
  /** error boundary / unknown component without fallback text */
  blockFailed: string;
  /** a block that was still loading when the user pressed Stop */
  blockCancelled: string;
  loading: string;
  nothingFound: string;
  /** "Show all {n}" (narrow carousel) */
  showAll: string;
  /** "Show {n} more" (load more) */
  showMore: string;
  /** submit button of a form that prepares a confirmation card (never "Save") */
  reviewChange: string;
  /** legacy block / a reply whose turn is still running: no actions */
  readOnly: string;
  /** a block action failed (network, 409 after the retry) */
  actionFailed: string;
  /** 429 from the interactions API */
  rateLimited: string;
  /** a background run's result post when its run-progress block is in the chat */
  runResultAbove: string;
  /** a block's prepared change, by the card's live state ({where} = proposalWhere) */
  proposalReview: string;
  proposalAwaiting: string;
  proposalDone: string;
  proposalDenied: string;
  proposalFailed: string;
  /** where that card is, seen from the block */
  proposalWhere: { below: string; above: string; elsewhere: string };
  /** scrolls to the card */
  showCard: string;
};

export const GENUI_STRINGS: Record<ChatLanguage, GenUiStrings> = {
  en: {
    expand: "Expand",
    close: "Close",
    updatedBelow: "Updated below",
    blockFailed: "This part could not be shown.",
    blockCancelled: "Stopped",
    loading: "Loading…",
    nothingFound: "Nothing found.",
    showAll: "Show all {n}",
    showMore: "Show {n} more",
    reviewChange: "Review change",
    readOnly: "View only",
    actionFailed: "That did not work. Please try again.",
    rateLimited: "Too many clicks — please wait a moment.",
    runResultAbove: "Result is in the progress card above",
    proposalReview: "Prepared — confirm it on the card {where}.",
    proposalAwaiting: "Submitted — waiting for approval (card {where}).",
    proposalDone: "Done — the result is on the card {where}.",
    proposalDenied: "Denied — see the card {where}.",
    proposalFailed: "Couldn't be applied — see the card {where}.",
    proposalWhere: { below: "below", above: "above", elsewhere: "in this chat" },
    showCard: "Show card",
  },
  zh: {
    expand: "展开",
    close: "关闭",
    updatedBelow: "已在下方更新",
    blockFailed: "这部分无法显示。",
    blockCancelled: "已停止",
    loading: "加载中…",
    nothingFound: "没有找到结果。",
    showAll: "查看全部 {n} 项",
    showMore: "再显示 {n} 项",
    reviewChange: "检查更改",
    readOnly: "仅供查看",
    actionFailed: "操作未成功，请重试。",
    rateLimited: "操作太频繁，请稍候。",
    runResultAbove: "结果见上方的进度卡片",
    proposalReview: "已准备——请在{where}的卡片中确认。",
    proposalAwaiting: "已提交——等待审批（见{where}的卡片）。",
    proposalDone: "已完成——结果见{where}的卡片。",
    proposalDenied: "已被拒绝——详见{where}的卡片。",
    proposalFailed: "未能执行——详见{where}的卡片。",
    proposalWhere: { below: "下方", above: "上方", elsewhere: "对话中" },
    showCard: "查看卡片",
  },
  ms: {
    expand: "Kembangkan",
    close: "Tutup",
    updatedBelow: "Dikemas kini di bawah",
    blockFailed: "Bahagian ini tidak dapat dipaparkan.",
    blockCancelled: "Dihentikan",
    loading: "Memuatkan…",
    nothingFound: "Tiada hasil ditemui.",
    showAll: "Tunjuk semua {n}",
    showMore: "Tunjuk {n} lagi",
    reviewChange: "Semak perubahan",
    readOnly: "Lihat sahaja",
    actionFailed: "Tidak berjaya. Sila cuba lagi.",
    rateLimited: "Terlalu banyak klik — sila tunggu sebentar.",
    runResultAbove: "Keputusan ada dalam kad kemajuan di atas",
    proposalReview: "Disediakan — sahkan pada kad {where}.",
    proposalAwaiting: "Dihantar — menunggu kelulusan (kad {where}).",
    proposalDone: "Selesai — keputusan ada pada kad {where}.",
    proposalDenied: "Ditolak — lihat kad {where}.",
    proposalFailed: "Tidak dapat dilaksanakan — lihat kad {where}.",
    proposalWhere: { below: "di bawah", above: "di atas", elsewhere: "dalam perbualan ini" },
    showCard: "Lihat kad",
  },
};

export function genuiStrings(lang: ChatLanguage): GenUiStrings {
  return GENUI_STRINGS[lang] ?? GENUI_STRINGS.en;
}
