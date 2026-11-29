"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { labelize, formatDateTime, timeAgo } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/shared/empty-state";
import { ChevronDown, Inbox, Mail, Send, ShieldAlert } from "lucide-react";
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
  agentId: string | null;
  agent: { id: string; name: string; agency: string | null } | null;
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

export function EnquiriesManager({
  enquiries,
  counts,
}: {
  enquiries: Enquiry[];
  counts: Record<string, number>;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<(typeof TABS)[number] | "ALL">("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const filtered = useMemo(() => {
    return enquiries.filter((e) => {
      if (tab !== "ALL" && e.status !== tab) return false;
      if (typeFilter !== "ALL" && e.type !== typeFilter) return false;
      if (q && !`${e.name} ${e.email} ${e.message}`.toLowerCase().includes(q.toLowerCase())) return false;
      return true;
    });
  }, [enquiries, tab, typeFilter, q]);

  const open = filtered.find((e) => e.id === openId) ?? null;

  async function setStatus(enquiry: Enquiry, status: string) {
    setBusyId(enquiry.id);
    const res = await fetch(`/api/admin/enquiries/${enquiry.id}`, {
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
    toast.success(`Enquiry marked ${labelize(status).toLowerCase()}`);
    startTransition(() => router.refresh());
  }

  async function sendReply(enquiry: Enquiry) {
    const text = reply.trim();
    if (text.length < 2) {
      toast.error("Write a short reply first.");
      return;
    }
    setBusyId(enquiry.id);
    const res = await fetch(`/api/admin/enquiries/${enquiry.id}`, {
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
        <h2 className="font-serif text-xl font-semibold tracking-tight">Enquiries &amp; complaints</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Platform-wide oversight of customer enquiries, agent-directory contacts and REPORT complaints.
        </p>
      </div>

      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by status">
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
              {t === "ALL" ? `All (${enquiries.length})` : `${labelize(t)} (${counts[t] ?? 0})`}
            </button>
          ))}
          <button
            role="tab"
            aria-selected={typeFilter === "REPORT"}
            onClick={() => setTypeFilter(typeFilter === "REPORT" ? "ALL" : "REPORT")}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              typeFilter === "REPORT" ? "border-destructive bg-destructive text-white" : "border-border bg-card text-muted-foreground hover:bg-muted"
            )}
          >
            <ShieldAlert className="h-3.5 w-3.5" /> Complaints ({counts.REPORT ?? 0})
          </button>
        </div>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email or message…" className="max-w-xs" aria-label="Search enquiries" />
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={Inbox} title="Nothing here" description="No enquiries match the current filters." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(280px,360px)_1fr]">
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
                  <span className="flex items-center gap-1.5">
                    <Badge variant="outline" className={`text-[9px] ${TYPE_BADGE[e.type] ?? ""}`}>{labelize(e.type)}</Badge>
                    <span className="truncate text-xs text-muted-foreground">{e.property?.title ?? e.agent?.name ?? "Platform"}</span>
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs text-muted-foreground">{e.message}</span>
                    <span className="shrink-0 text-[10px] text-muted-foreground">{timeAgo(e.createdAt)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>

          {open && (
            <div className="flex min-h-[320px] flex-col overflow-hidden rounded-lg border bg-card">
              <div className="border-b px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-serif text-base font-semibold">{open.name}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1"><Mail className="h-3 w-3" /> {open.email}</span>
                      {open.phone && <span>{open.phone}</span>}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className={`text-[10px] ${TYPE_BADGE[open.type] ?? ""}`}>{labelize(open.type)}</Badge>
                    <Badge variant="outline" className={`text-[10px] ${STATUS_BADGE[open.status] ?? ""}`}>{labelize(open.status)}</Badge>
                  </div>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {open.property ? (
                    <>
                      Listing:{" "}
                      <a href={`/property/${open.property.slug}`} target="_blank" rel="noreferrer" className="font-medium text-bronze-dark hover:underline">
                        {open.property.title}
                      </a>
                    </>
                  ) : (
                    "Platform enquiry (no listing attached)"
                  )}
                  {open.agent && (
                    <>
                      {" · "}Routed to agent <span className="font-medium text-foreground">{open.agent.name}</span>
                      {open.agent.agency ? ` (${open.agent.agency})` : ""}
                    </>
                  )}
                </p>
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

              <div className="max-h-[320px] flex-1 overflow-y-auto px-5 py-4 scrollbar-thin" aria-label="Conversation">
                <ol className="flex flex-col gap-4">
                  {open.messages.map((m) => (
                    <li key={m.id} className={cn("flex flex-col gap-1", m.authorRole === "ADMIN" && "items-end")}>
                      <div
                        className={cn(
                          "max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm leading-relaxed",
                          m.authorRole === "ADMIN" ? "bg-charcoal text-white" : "bg-muted text-foreground"
                        )}
                      >
                        {m.body}
                      </div>
                      <p className="text-[10px] text-muted-foreground">
                        {m.authorRole === "ADMIN" ? `${m.authorName} (platform team)` : m.authorRole === "AGENT" ? `${m.authorName} (agent)` : m.authorName} · {formatDateTime(m.createdAt)}
                      </p>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="border-t px-5 py-4">
                <Textarea
                  rows={3}
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder="Reply as the RumahIQ platform team…"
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
