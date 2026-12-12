"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { labelize, timeAgo } from "@/lib/core/format";
import { apiErrorMessage, apiJson } from "@/lib/core/api-client";
import { ENQUIRY_STATUS_BADGE, ENQUIRY_TYPE_BADGE } from "@/lib/core/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusTabs } from "@/components/shared/status-tabs";
import { EnquiryStatusActions, EnquiryThread, type EnquiryMessage } from "@/components/shared/enquiry-thread";
import { Inbox, Mail, Send } from "lucide-react";
import { cn } from "@/lib/core/utils";

type Enquiry = {
  id: string;
  type: string;
  name: string;
  email: string;
  phone: string | null;
  message: string;
  status: string;
  createdAt: Date | string;
  updatedAt: Date | string;
  property: { id: string; slug: string; title: string } | null;
  messages: EnquiryMessage[];
};

const TABS = ["ALL", "NEW", "IN_PROGRESS", "RESOLVED"] as const;

export function EnquiriesInbox({ enquiries }: { enquiries: Enquiry[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<(typeof TABS)[number]>("ALL");
  const [openId, setOpenId] = useState<string | null>(enquiries[0]?.id ?? null);
  const [reply, setReply] = useState("");
  const [, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(
    () => (tab === "ALL" ? enquiries : enquiries.filter((enquiry) => enquiry.status === tab)),
    [enquiries, tab]
  );
  const counts = useMemo(() => {
    const countByStatus: Record<string, number> = { ALL: enquiries.length };
    for (const enquiry of enquiries) countByStatus[enquiry.status] = (countByStatus[enquiry.status] ?? 0) + 1;
    return countByStatus;
  }, [enquiries]);

  const selected = filtered.find((enquiry) => enquiry.id === openId) ?? null;

  async function setStatus(enquiry: Enquiry, status: string) {
    setBusyId(enquiry.id);
    try {
      await apiJson(`/api/agent/enquiries/${enquiry.id}`, { method: "PATCH", body: JSON.stringify({ status }) }, "Could not update the enquiry.");
    } catch (error) {
      toast.error(apiErrorMessage(error, "Could not update the enquiry."));
      return;
    } finally {
      setBusyId(null);
    }
    toast.success(`Lead marked ${labelize(status).toLowerCase()}`);
    startTransition(() => router.refresh());
  }

  async function sendReply(enquiry: Enquiry) {
    const text = reply.trim();
    if (text.length < 2) {
      toast.error("Write a short reply first.");
      return;
    }
    setBusyId(enquiry.id);
    try {
      await apiJson(
        `/api/agent/enquiries/${enquiry.id}/messages`,
        { method: "POST", body: JSON.stringify({ body: text }) },
        "Could not send the reply."
      );
    } catch (error) {
      toast.error(apiErrorMessage(error, "Could not send the reply."));
      return;
    } finally {
      setBusyId(null);
    }
    setReply("");
    toast.success("Reply sent");
    startTransition(() => router.refresh());
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="font-serif text-xl font-semibold tracking-tight">Enquiry inbox</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Leads from your listings and the agent directory. Track each lead from new to resolved.
        </p>
      </div>

      <StatusTabs tabs={TABS} active={tab} onSelect={setTab} counts={counts} ariaLabel="Filter enquiries by status" />

      {filtered.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="No enquiries in this view"
          description="When buyers or renters contact you, their messages appear here as leads."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(280px,360px)_1fr]">
          {/* list */}
          <ul className="flex max-h-[640px] flex-col overflow-y-auto rounded-lg border bg-card scrollbar-thin" aria-label="Enquiry list">
            {filtered.map((enquiry) => (
              <li key={enquiry.id}>
                <button
                  onClick={() => setOpenId(enquiry.id)}
                  className={cn(
                    "flex w-full flex-col gap-1 border-b px-4 py-3 text-left transition-colors last:border-b-0",
                    openId === enquiry.id ? "bg-bronze-50/60" : "hover:bg-muted/60"
                  )}
                  aria-expanded={openId === enquiry.id}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{enquiry.name}</span>
                    <Badge variant="outline" className={`shrink-0 text-[10px] ${ENQUIRY_STATUS_BADGE[enquiry.status] ?? ""}`}>
                      {labelize(enquiry.status)}
                    </Badge>
                  </span>
                  <span className="truncate text-xs text-muted-foreground">{enquiry.property?.title ?? "General enquiry"}</span>
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs text-muted-foreground">{enquiry.message}</span>
                    <span className="shrink-0 text-[10px] text-muted-foreground">{timeAgo(enquiry.createdAt)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>

          {/* detail */}
          {selected && (
            <div className="flex min-h-[320px] flex-col overflow-hidden rounded-lg border bg-card">
              <div className="border-b px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-serif text-base font-semibold">{selected.name}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1"><Mail className="h-3 w-3" /> {selected.email}</span>
                      {selected.phone && <span className="inline-flex items-center gap-1">{selected.phone}</span>}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className={`text-[10px] ${ENQUIRY_TYPE_BADGE[selected.type] ?? ""}`}>{labelize(selected.type)}</Badge>
                    <Badge variant="outline" className={`text-[10px] ${ENQUIRY_STATUS_BADGE[selected.status] ?? ""}`}>{labelize(selected.status)}</Badge>
                  </div>
                </div>
                {selected.property && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Regarding:{" "}
                    <a href={`/property/${selected.property.slug}`} target="_blank" rel="noreferrer" className="font-medium text-bronze-dark hover:underline">
                      {selected.property.title}
                    </a>
                  </p>
                )}
                <EnquiryStatusActions status={selected.status} disabled={busyId === selected.id} onChange={(status) => setStatus(selected, status)} />
              </div>

              <EnquiryThread
                messages={selected.messages}
                ownRole="AGENT"
                authorLabel={(message) => (message.authorRole === "AGENT" ? "You" : message.authorName)}
                className="max-h-[340px]"
              />

              {/* reply */}
              <div className="border-t px-5 py-4">
                <Textarea
                  rows={3}
                  value={reply}
                  onChange={(event) => setReply(event.target.value)}
                  placeholder="Write your reply to this customer…"
                  aria-label="Reply"
                />
                <div className="mt-3 flex justify-end">
                  <Button
                    onClick={() => sendReply(selected)}
                    disabled={busyId === selected.id || reply.trim().length < 2}
                    className="bg-bronze text-white hover:bg-bronze-dark"
                  >
                    <Send className="mr-1.5 h-4 w-4" /> Send reply
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
