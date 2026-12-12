"use client";

/**
 * Usage line of one reply (DESIGN D4 + owner decision 5): model actually used (Auto's pick shown
 * as "Auto → model") · tokens · credits. On desktop it shows on hover / focus of the reply with the
 * split in a tooltip; on a phone an ⓘ button opens the same details.
 */
import { Info } from "lucide-react";
import type { ChatUsage } from "@/lib/ai/assistants/types";
import { fillText } from "@/lib/chat/chat-i18n";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { usedModel } from "./chat-usage";
import { useDock } from "./dock-context";
import { formatCredits, formatTokenCount, formatTokens } from "@/lib/core/format";

export function MessageUsage({ usage, steps }: {
  usage: ChatUsage;
  /** tool steps the reply used */
  steps: number;
}) {
  const { isDesktop, t } = useDock();
  const name = usedModel(usage);
  const shownName = usage.auto ? fillText(t.autoPicked, { model: name }) : name;
  // a reply from the daily free messages says "free" instead of "0 sen"
  const credits = usage.free ? t.freeReply : usage.creditsSen !== null ? formatCredits(usage.creditsSen) : null;
  const line = [shownName, formatTokens(usage.totalTokens), credits].filter(Boolean).join(" · ");
  const details = (
    <span className="flex flex-col gap-0.5 text-xs">
      <span>{fillText(t.tokensSplit, { in: formatTokenCount(usage.promptTokens), out: formatTokenCount(usage.completionTokens) })}</span>
      {steps > 0 && <span>{fillText(t.stepsUsed, { count: steps })}</span>}
      <span>{usage.free ? t.freeReplyDetail : credits ?? t.notCharged}</span>
      <span className="opacity-80">{t.approvalsFree}</span>
    </span>
  );

  if (isDesktop) {
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              className="ml-auto min-w-0 rounded px-1 text-right text-[11px] tabular-nums text-muted-foreground opacity-0 transition-opacity group-hover/reply:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {line}
            </button>
          </TooltipTrigger>
          <TooltipContent side="top">{details}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label={t.usageDetails} className="ml-auto flex size-11 items-center justify-center rounded-md text-muted-foreground">
          <Info className="size-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" className="w-auto max-w-64 p-3">
        <p className="mb-1 text-xs font-medium tabular-nums">{line}</p>
        {details}
      </PopoverContent>
    </Popover>
  );
}
