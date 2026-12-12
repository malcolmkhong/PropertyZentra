"use client";

import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/core/format";
import { cn } from "@/lib/core/utils";

export type EnquiryMessage = {
  id: string;
  authorRole: string;
  authorName: string;
  body: string;
  createdAt: Date | string;
};

/**
 * Status buttons of an open enquiry (agent inbox and admin enquiries): NEW → start progress /
 * resolve, IN_PROGRESS → resolve, RESOLVED → reopen.
 */
export function EnquiryStatusActions({
  status,
  disabled,
  onChange,
}: {
  status: string;
  disabled: boolean;
  onChange: (status: string) => void;
}) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {status === "NEW" && (
        <>
          <Button size="sm" variant="outline" disabled={disabled} onClick={() => onChange("IN_PROGRESS")}>
            Start progress
          </Button>
          <Button size="sm" variant="outline" disabled={disabled} onClick={() => onChange("RESOLVED")}>
            Mark resolved
          </Button>
        </>
      )}
      {status === "IN_PROGRESS" && (
        <Button size="sm" variant="outline" disabled={disabled} onClick={() => onChange("RESOLVED")}>
          Mark resolved
        </Button>
      )}
      {status === "RESOLVED" && (
        <Button size="sm" variant="outline" disabled={disabled} onClick={() => onChange("IN_PROGRESS")}>
          Reopen
        </Button>
      )}
    </div>
  );
}

/**
 * Conversation of an enquiry as seen by the staff side (agent inbox, admin enquiries): messages
 * written by `ownRole` are right-aligned dark bubbles, everyone else's muted bubbles on the left.
 */
export function EnquiryThread({
  messages,
  ownRole,
  authorLabel,
  className,
}: {
  messages: EnquiryMessage[];
  ownRole: string;
  /** Name line under a bubble, e.g. "You" for own messages. */
  authorLabel: (message: EnquiryMessage) => string;
  className?: string;
}) {
  return (
    <div className={cn("flex-1 overflow-y-auto px-5 py-4 scrollbar-thin", className)} aria-label="Conversation">
      <ol className="flex flex-col gap-4">
        {messages.map((message) => {
          const isOwn = message.authorRole === ownRole;
          return (
            <li key={message.id} className={cn("flex flex-col gap-1", isOwn && "items-end")}>
              <div
                className={cn(
                  "max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm leading-relaxed",
                  isOwn ? "bg-charcoal text-white" : "bg-muted text-foreground"
                )}
              >
                {message.body}
              </div>
              <p className="text-[10px] text-muted-foreground">
                {authorLabel(message)} · {formatDateTime(message.createdAt)}
              </p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
