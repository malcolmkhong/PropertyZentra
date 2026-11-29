"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { labelize, formatDateTime, timeAgo } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/shared/empty-state";
import { ChevronDown, Inbox, Mail, MessageSquare, Send } from "lucide-react";
import { cn } from "@/lib/utils";

type Message = {
  id: string;
  authorRole: string;
  authorName: string;
  body: string;
  createdAt: Date | string;
};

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
  messages: Message[];
};

const STATUS_BADGE: Record<string, string> = {
  NEW: "border-bronze-light bg-bronze-100 text-bronze-dark",
  IN_PROGRESS: "",
  RESOLVED: "border-transparent bg-muted text-muted-foreground",
};

const TYPE_BADGE: Record<string, string> = {
  GENERAL: "",
  VIEWING: "border-bronze-light bg-bronze-50 text-bronze-dark",
  REPORT: "border-destructive/40 bg-destructive/10 text-destructive",
  AGENT_CONTACT: "border-transparent bg-charcoal text-white",
};

const TABS = ["NEW", "IN_PROGRESS", "RESOLVED"] as const;

export function EnquiriesInbox({ enquiries }: { enquiries: Enquiry[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<(typeof TABS)[number] | "ALL">("ALL");
  const [openId, setOpenId] = useState<string | null>(enquiries[0]?.id ?? null);
  const [reply, setReply] = useState("");
  const [sending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => (tab === "ALL" ? enquiries : enquiries.filter((e) => e.status === tab)), [enquiries, tab]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { ALL: enquiries.length };
    for (const e of enquiries) c[e.status] = (c[e.status] ?? 0) + 1;
    return c;
  }, [enquiries]);

  const open = filtered.find((e) => e.id === openId) ?? null;

  async function setStatus(enquiry: Enquiry, status: string) {
    setBusyId(enquiry.id);
    const res = await fetch(`/api/agent/enquiries/${enquiry.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const data = await res.json().catch(() => null);
    setBusyId(null);
    if (!res.ok) {
      toast.error(data?.error || "Could not update the enquiry.");
      return;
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
    const res = await fetch(`/api/agent/enquiries/${enquiry.id}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: text }),
    });
    const data = await res.json().catch(() => null);
    setBusyId(null);
    if (!res.ok) {
      toast.error(data?.error || "Could not send the reply.");
      return;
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

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter enquiries by status">
        {(["ALL", ...TABS] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              tab === t ? "border-charcoal bg-charcoal text-white" : "border-border bg-card text-muted-foreground hover:bg-muted"
            }`}
          >
            {t === "ALL" ? "All" : labelize(t)} ({counts[t] ?? 0})
          </button>
        ))}
      </div>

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
            {filtered.map((e) => (
              <li key={e.id}>
                <button
                  onClick={() => setOpenId(e.id)}
                  className={cn(
                    "flex w-full flex-col gap-1 border-b px-4 py-3 text-left transition-colors last:border-b-0",
                    openId === e.id ? "bg-bronze-50/60" : "hover:bg-muted/60"
                  )}
                  aria-expanded={openId === e.id}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{e.name}</span>
                    <Badge variant="outline" className={`shrink-0 text-[10px] ${STATUS_BADGE[e.status] ?? ""}`}>
                      {labelize(e.status)}
                    </Badge>
                  </span>
                  <span className="truncate text-xs text-muted-foreground">{e.property?.title ?? "General enquiry"}</span>
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs text-muted-foreground">{e.message}</span>
                    <span className="shrink-0 text-[10px] text-muted-foreground">{timeAgo(e.createdAt)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>

          {/* detail */}
          {open && (
            <div className="flex min-h-[320px] flex-col overflow-hidden rounded-lg border bg-card">
              <div className="border-b px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-serif text-base font-semibold">{open.name}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1"><Mail className="h-3 w-3" /> {open.email}</span>
                      {open.phone && <span className="inline-flex items-center gap-1">{open.phone}</span>}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className={`text-[10px] ${TYPE_BADGE[open.type] ?? ""}`}>{labelize(open.type)}</Badge>
                    <Badge variant="outline" className={`text-[10px] ${STATUS_BADGE[open.status] ?? ""}`}>{labelize(open.status)}</Badge>
                  </div>
                </div>
                {open.property && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Regarding:{" "}
                    <a href={`/property/${open.property.slug}`} target="_blank" rel="noreferrer" className="font-medium text-bronze-dark hover:underline">
                      {open.property.title}
                    </a>
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {open.status === "NEW" && (
                    <>
                      <Button size="sm" variant="outline" disabled={busyId === open.id} onClick={() => setStatus(open, "IN_PROGRESS")}>
                        Start progress
                      </Button>
                      <Button size="sm" variant="outline" disabled={busyId === open.id} onClick={() => setStatus(open, "RESOLVED")}>
                        Mark resolved
                      </Button>
                    </>
                  )}
                  {open.status === "IN_PROGRESS" && (
                    <Button size="sm" variant="outline" disabled={busyId === open.id} onClick={() => setStatus(open, "RESOLVED")}>
                      Mark resolved
                    </Button>
                  )}
                  {open.status === "RESOLVED" && (
                    <Button size="sm" variant="outline" disabled={busyId === open.id} onClick={() => setStatus(open, "IN_PROGRESS")}>
                      Reopen
                    </Button>
                  )}
                </div>
              </div>

              {/* thread */}
              <div className="max-h-[340px] flex-1 overflow-y-auto px-5 py-4 scrollbar-thin" aria-label="Conversation">
                <ol className="flex flex-col gap-4">
                  {open.messages.map((m) => (
                    <li key={m.id} className={cn("flex flex-col gap-1", m.authorRole === "AGENT" && "items-end")}>
                      <div className={cn(
                        "max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm leading-relaxed",
                        m.authorRole === "AGENT" ? "bg-charcoal text-white" : "bg-muted text-foreground"
                      )}>
                        {m.body}
                      </div>
                      <p className="text-[10px] text-muted-foreground">
                        {m.authorRole === "AGENT" ? "You" : m.authorName} · {formatDateTime(m.createdAt)}
                      </p>
                    </li>
                  ))}
                </ol>
              </div>

              {/* reply */}
              <div className="border-t px-5 py-4">
                <Textarea
                  rows={3}
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder="Write your reply to this customer…"
                  aria-label="Reply"
                />
                <div className="mt-3 flex justify-end">
                  <Button
                    onClick={() => sendReply(open)}
                    disabled={busyId === open.id || reply.trim().length < 2}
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
