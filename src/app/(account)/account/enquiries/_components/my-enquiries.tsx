"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { labelize, formatDateTime, timeAgo } from "@/lib/core/format";
import { ENQUIRY_STATUS_BADGE } from "@/lib/core/status-badges";
import { apiErrorMessage, apiJson } from "@/lib/core/api-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/shared/empty-state";
import { ChevronDown, Inbox, Mail, Send } from "lucide-react";
import { cn } from "@/lib/core/utils";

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
  message: string;
  status: string;
  createdAt: Date | string;
  updatedAt: Date | string;
  property: { id: string; slug: string; title: string } | null;
  agent: { id: string; name: string; agency: string | null } | null;
  messages: Message[];
};

export function MyEnquiries({ enquiries }: { enquiries: Enquiry[] }) {
  const router = useRouter();
  const [openIds, setOpenIds] = useState<Set<string>>(new Set(enquiries.slice(0, 1).map((enquiry) => enquiry.id)));
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function toggle(id: string) {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function sendReply(enquiry: Enquiry) {
    const text = (replyDrafts[enquiry.id] || "").trim();
    if (text.length < 2) {
      toast.error("Write a short message first.");
      return;
    }
    setBusyId(enquiry.id);
    try {
      await apiJson(
        `/api/account/enquiries/${enquiry.id}/messages`,
        { method: "POST", body: JSON.stringify({ body: text }) },
        "Could not send your message."
      );
    } catch (error) {
      toast.error(apiErrorMessage(error, "Could not send your message."));
      return;
    } finally {
      setBusyId(null);
    }
    setReplyDrafts((drafts) => ({ ...drafts, [enquiry.id]: "" }));
    toast.success("Message sent");
    startTransition(() => router.refresh());
  }

  if (enquiries.length === 0) {
    return (
      <EmptyState
        icon={Inbox}
        title="No enquiries yet"
        description="When you contact an agent about a listing, the conversation shows up here."
      />
    );
  }

  return (
    <ul className="flex flex-col gap-3" aria-label="My enquiries">
      {enquiries.map((enquiry) => {
        const isOpen = openIds.has(enquiry.id);
        return (
          <li key={enquiry.id} className="overflow-hidden rounded-lg border bg-card">
            <button
              onClick={() => toggle(enquiry.id)}
              className="flex w-full items-start justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-muted/60"
              aria-expanded={isOpen}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium">{enquiry.property?.title ?? labelize(enquiry.type) + " enquiry"}</p>
                  <Badge variant="outline" className={`text-[10px] ${ENQUIRY_STATUS_BADGE[enquiry.status] ?? ""}`}>
                    {labelize(enquiry.status)}
                  </Badge>
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                  <span>To: {enquiry.agent?.name ?? "PropertyZentra team"}{enquiry.agent?.agency ? ` (${enquiry.agent.agency})` : ""}</span>
                  <span>Sent {timeAgo(enquiry.createdAt)}</span>
                  <span className="inline-flex items-center gap-1"><Mail className="h-3 w-3" /> {enquiry.messages.length} message{enquiry.messages.length > 1 ? "s" : ""}</span>
                </p>
              </div>
              <ChevronDown className={cn("mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
            </button>

            {isOpen && (
              <div className="border-t px-4 py-4">
                <ol className="flex flex-col gap-4" aria-label="Conversation">
                  {enquiry.messages.map((message) => (
                    <li key={message.id} className={cn("flex flex-col gap-1", message.authorRole === "USER" && "items-end")}>
                      <div
                        className={cn(
                          "max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm leading-relaxed",
                          message.authorRole === "AGENT" ? "border border-bronze/40 bg-bronze-50 text-foreground" : "bg-muted text-foreground"
                        )}
                      >
                        {message.body}
                      </div>
                      <p className="text-[10px] text-muted-foreground">
                        {message.authorRole === "AGENT" ? `${message.authorName} (agent)` : message.authorRole === "ADMIN" ? `${message.authorName} (platform team)` : "You"} · {formatDateTime(message.createdAt)}
                      </p>
                    </li>
                  ))}
                </ol>

                {enquiry.status !== "RESOLVED" && (
                  <div className="mt-4 border-t pt-4">
                    <Textarea
                      rows={2}
                      value={replyDrafts[enquiry.id] ?? ""}
                      onChange={(event) => setReplyDrafts((drafts) => ({ ...drafts, [enquiry.id]: event.target.value }))}
                      placeholder="Add to this conversation…"
                      aria-label={`Reply to enquiry about ${enquiry.property?.title ?? "your enquiry"}`}
                    />
                    <div className="mt-2.5 flex justify-end">
                      <Button
                        size="sm"
                        className="bg-bronze text-white hover:bg-bronze-dark"
                        disabled={busyId === enquiry.id || (replyDrafts[enquiry.id] ?? "").trim().length < 2}
                        onClick={() => sendReply(enquiry)}
                      >
                        <Send className="mr-1.5 h-3.5 w-3.5" /> Send
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
