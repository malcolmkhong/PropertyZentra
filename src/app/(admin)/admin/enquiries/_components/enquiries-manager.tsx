"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { labelize, timeAgo } from "@/lib/core/format";
import { apiErrorMessage, apiJson } from "@/lib/core/api-client";
import { ENQUIRY_STATUS_BADGE, ENQUIRY_TYPE_BADGE } from "@/lib/core/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusTabs } from "@/components/shared/status-tabs";
import { EnquiryStatusActions, EnquiryThread, type EnquiryMessage } from "@/components/shared/enquiry-thread";
import { Inbox, Mail, Send, ShieldAlert } from "lucide-react";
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
  agentId: string | null;
  agent: { id: string; name: string; agency: string | null } | null;
  property: { id: string; slug: string; title: string } | null;
  messages: EnquiryMessage[];
};

const TABS = ["ALL", "NEW", "IN_PROGRESS", "RESOLVED"] as const;

export function EnquiriesManager({
  enquiries,
  counts,
}: {
  enquiries: Enquiry[];
  counts: Record<string, number>;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<(typeof TABS)[number]>("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const filtered = useMemo(() => {
    return enquiries.filter((enquiry) => {
      if (tab !== "ALL" && enquiry.status !== tab) return false;
      if (typeFilter !== "ALL" && enquiry.type !== typeFilter) return false;
      if (search && !`${enquiry.name} ${enquiry.email} ${enquiry.message}`.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [enquiries, tab, typeFilter, search]);

  useEffect(() => { setReply(""); }, [openId]);

  const selected = filtered.find((enquiry) => enquiry.id === openId) ?? null;

  async function setStatus(enquiry: Enquiry, status: string) {
    setBusyId(enquiry.id);
    try {
      await apiJson(`/api/admin/enquiries/${enquiry.id}`, { method: "PATCH", body: JSON.stringify({ status }) }, "Could not update the enquiry.");
    } catch (error) {
      toast.error(apiErrorMessage(error, "Could not update the enquiry."));
      return;
    } finally {
      setBusyId(null);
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
    try {
      await apiJson(`/api/admin/enquiries/${enquiry.id}`, { method: "POST", body: JSON.stringify({ body: text }) }, "Could not send the reply.");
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
        <h2 className="font-serif text-xl font-semibold tracking-tight">Enquiries &amp; complaints</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Platform-wide oversight of customer enquiries, agent-directory contacts and REPORT complaints.
        </p>
      </div>

      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <StatusTabs
          tabs={TABS}
          active={tab}
          onSelect={setTab}
          counts={{ ...counts, ALL: enquiries.length }}
          ariaLabel="Filter by status"
        >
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
        </StatusTabs>
        <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, email or message…" className="max-w-xs" aria-label="Search enquiries" />
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={Inbox} title="Nothing here" description="No enquiries match the current filters." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(280px,360px)_1fr]">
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
                  <span className="flex items-center gap-1.5">
                    <Badge variant="outline" className={`text-[9px] ${ENQUIRY_TYPE_BADGE[enquiry.type] ?? ""}`}>{labelize(enquiry.type)}</Badge>
                    <span className="truncate text-xs text-muted-foreground">{enquiry.property?.title ?? enquiry.agent?.name ?? "Platform"}</span>
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs text-muted-foreground">{enquiry.message}</span>
                    <span className="shrink-0 text-[10px] text-muted-foreground">{timeAgo(enquiry.createdAt)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>

          {selected && (
            <div className="flex min-h-[320px] flex-col overflow-hidden rounded-lg border bg-card">
              <div className="border-b px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-serif text-base font-semibold">{selected.name}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1"><Mail className="h-3 w-3" /> {selected.email}</span>
                      {selected.phone && <span>{selected.phone}</span>}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className={`text-[10px] ${ENQUIRY_TYPE_BADGE[selected.type] ?? ""}`}>{labelize(selected.type)}</Badge>
                    <Badge variant="outline" className={`text-[10px] ${ENQUIRY_STATUS_BADGE[selected.status] ?? ""}`}>{labelize(selected.status)}</Badge>
                  </div>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {selected.property ? (
                    <>
                      Listing:{" "}
                      <a href={`/property/${selected.property.slug}`} target="_blank" rel="noreferrer" className="font-medium text-bronze-dark hover:underline">
                        {selected.property.title}
                      </a>
                    </>
                  ) : (
                    "Platform enquiry (no listing attached)"
                  )}
                  {selected.agent && (
                    <>
                      {" · "}Routed to agent <span className="font-medium text-foreground">{selected.agent.name}</span>
                      {selected.agent.agency ? ` (${selected.agent.agency})` : ""}
                    </>
                  )}
                </p>
                <EnquiryStatusActions status={selected.status} disabled={busyId === selected.id} onChange={(status) => setStatus(selected, status)} />
              </div>

              <EnquiryThread
                messages={selected.messages}
                ownRole="ADMIN"
                authorLabel={(message) =>
                  message.authorRole === "ADMIN"
                    ? `${message.authorName} (platform team)`
                    : message.authorRole === "AGENT"
                      ? `${message.authorName} (agent)`
                      : message.authorName
                }
                className="max-h-[320px]"
              />

              <div className="border-t px-5 py-4">
                <Textarea
                  rows={3}
                  value={reply}
                  onChange={(event) => setReply(event.target.value)}
                  placeholder="Reply as the PropertyZentra platform team…"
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
