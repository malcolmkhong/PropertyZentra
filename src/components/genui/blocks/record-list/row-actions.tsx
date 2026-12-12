"use client";

/**
 * Row actions of record-list: a member cancels their viewing request, an agent / admin confirms or
 * declines a new one, anyone replies to an enquiry, an agent / admin changes a lead's status. Each
 * only PREPARES the change (`propose`): the confirmation card appears in the reply and the row shows
 * that card's live status (ProposalNote; the card id is saved in the block state). Gate refusals show under the row.
 */
import { useState } from "react";
import { CalendarCheck, CalendarX, Reply, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import { genuiStrings } from "@/lib/genui/i18n";
import type { ActorRole } from "@/lib/ai/assistants/types";
import type { BlockViewProps } from "@/lib/genui/types";
import { cn } from "@/lib/core/utils";
import { leadStatusLabel } from "@/lib/services/lead-status";
import { outcomeErrorText } from "../action-form/outcome";
import { ProposalNote, proposalClosed, useProposalState } from "../../proposal-note";
import { CANCELLABLE_VIEWING, LEAD_STATUSES, type RecordListState, type RecordRow, type RecordType } from "./spec";

export const ROW_ACTION_TEXT: Record<ChatLanguage, { cancel: string; confirm: string; decline: string; reply: string; replyLabel: string; sendReply: string; status: string; close: string }> = {
  en: { cancel: "Cancel request", confirm: "Confirm", decline: "Decline", reply: "Reply", replyLabel: "Your reply", sendReply: "Review reply", status: "Lead status", close: "Close" },
  zh: { cancel: "取消请求", confirm: "确认", decline: "拒绝", reply: "回复", replyLabel: "您的回复", sendReply: "预览回复", status: "客户状态", close: "关闭" },
  ms: { cancel: "Batal permintaan", confirm: "Sahkan", decline: "Tolak", reply: "Balas", replyLabel: "Balasan anda", sendReply: "Semak balasan", status: "Status prospek", close: "Tutup" },
};

const ROW_BUTTON = "h-7 gap-1 px-1.5 text-[11px] font-medium text-bronze-dark hover:text-bronze-dark max-sm:h-11";

/** Which row actions this viewer gets for this record. */
export function rowActionsFor(recordType: RecordType, row: RecordRow, role: ActorRole): { cancel: boolean; answer: boolean; reply: boolean; lead: boolean } {
  return {
    cancel: recordType === "viewing" && role === "USER" && CANCELLABLE_VIEWING.includes(row.status),
    answer: recordType === "viewing" && role !== "USER" && row.status === "REQUESTED",
    reply: recordType === "enquiry" && row.status !== "RESOLVED",
    lead: recordType === "lead" && role !== "USER",
  };
}

type RowActionsProps = Pick<BlockViewProps<unknown, RecordListState>, "lang" | "role" | "onAction" | "state"> & { recordType: RecordType; row: RecordRow };

export function RowActions({ recordType, row, lang, role, state, onAction }: RowActionsProps) {
  const text = ROW_ACTION_TEXT[lang];
  const allowed = rowActionsFor(recordType, row, role);
  const [replying, setReplying] = useState(false);
  const [message, setMessage] = useState("");
  const [leadStatus, setLeadStatus] = useState(row.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preparedId = state?.proposed?.[row.id];
  const prepared = useProposalState(preparedId);

  // the card's live status; a cancelled / expired card offers the row actions again
  if (preparedId && !proposalClosed(prepared)) return <ProposalNote approvalId={preparedId} lang={lang} />;
  if (!allowed.cancel && !allowed.answer && !allowed.reply && !allowed.lead) return null;

  /** propose → remember the prepared row in the block state */
  const propose = async (action: string, args: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const outcome = await onAction(action, args);
      if (outcome.ok && outcome.action) await onAction("proposed", { proposed: { ...(state?.proposed ?? {}), [row.id]: outcome.action.approvalId } });
      setError(outcomeErrorText(outcome, lang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1">
        {allowed.cancel && (
          <Button type="button" variant="ghost" size="sm" disabled={busy} className={ROW_BUTTON} onClick={() => void propose("cancelViewing", { id: row.id })}>
            <XCircle className="size-3.5" aria-hidden />{text.cancel}
          </Button>
        )}
        {allowed.answer && (
          <>
            <Button type="button" variant="ghost" size="sm" disabled={busy} className={ROW_BUTTON} onClick={() => void propose("answerViewing", { id: row.id, status: "SCHEDULED" })}>
              <CalendarCheck className="size-3.5" aria-hidden />{text.confirm}
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={busy} className={ROW_BUTTON} onClick={() => void propose("answerViewing", { id: row.id, status: "DECLINED" })}>
              <CalendarX className="size-3.5" aria-hidden />{text.decline}
            </Button>
          </>
        )}
        {allowed.reply && !replying && (
          <Button type="button" variant="ghost" size="sm" disabled={busy} className={ROW_BUTTON} aria-expanded={false} onClick={() => setReplying(true)}>
            <Reply className="size-3.5" aria-hidden />{text.reply}
          </Button>
        )}
        {allowed.lead && (
          <span className="inline-flex items-center gap-1">
            <label htmlFor={`lead-${row.id}`} className="sr-only">{text.status}</label>
            <select
              id={`lead-${row.id}`}
              value={leadStatus}
              disabled={busy}
              onChange={(event) => setLeadStatus(event.target.value)}
              className="h-7 rounded-md border bg-transparent px-1.5 text-[11px] max-sm:h-11"
            >
              {LEAD_STATUSES.map((status) => <option key={status} value={status}>{leadStatusLabel(status)}</option>)}
            </select>
            <Button type="button" variant="ghost" size="sm" disabled={busy || leadStatus === row.status} className={ROW_BUTTON} onClick={() => void propose("leadStatus", { id: row.id, status: leadStatus })}>
              {genuiStrings(lang).reviewChange}
            </Button>
          </span>
        )}
      </div>
      {replying && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`reply-${row.id}`} className="sr-only">{text.replyLabel}</label>
          <Textarea id={`reply-${row.id}`} rows={3} maxLength={4000} placeholder={text.replyLabel} value={message} disabled={busy} onChange={(event) => setMessage(event.target.value)} className="text-sm" />
          <div className="flex gap-1">
            <Button type="button" size="sm" disabled={busy || message.trim().length < 2} className={cn(ROW_BUTTON, "bg-bronze text-white hover:bg-bronze-dark hover:text-white")} onClick={() => void propose("replyEnquiry", { inquiryId: row.id, message: message.trim() })}>
              {text.sendReply}
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={busy} className={ROW_BUTTON} onClick={() => setReplying(false)}>{text.close}</Button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-[11px] text-destructive">{error}</p>}
    </div>
  );
}
