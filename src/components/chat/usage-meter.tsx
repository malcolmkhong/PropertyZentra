"use client";

/**
 * Context meter chip of the dock header (DESIGN D4): what this chat has used so far — credits for
 * paying users, tokens for free use (admins). Click / tap for the details: credits and tokens of
 * this chat, the last reply, and the balance with a top-up link (or the provider's cost for admins).
 * After a 402 the chip turns destructive and shows the real balance. Paying users with a daily free
 * allowance see "Free today: X of N messages left" next to the balance, and when it resets
 * ("Resets at 12:00 am Malaysia time (in 3h 20m)", G17).
 */
import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { fillText, type ChatStrings } from "@/lib/chat/chat-i18n";
import { formatCredits, formatSen, formatTokenCount, formatTokens, formatUsd } from "@/lib/core/format";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/core/utils";
import type { ChatMeter } from "./chat-usage";
import { DockPopover } from "./dock-popover";
import { resetLine } from "./dock-format";

/** A paying user's daily free messages: left / total today, and the next reset (ISO; null: next Malaysia midnight). */
export type FreeToday = { left: number; total: number; resetsAt: string | null };

/** Small ring: the filled share is this chat's spend against what is left (hidden when the header is tight). */
function MeterRing({ share }: { share: number }) {
  const circumference = 2 * Math.PI * 5;
  return (
    <svg viewBox="0 0 14 14" className="size-3.5 shrink-0 -rotate-90 max-sm:hidden @max-[380px]/header:hidden" aria-hidden>
      <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
      <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeDasharray={`${circumference * Math.min(1, Math.max(0, share))} ${circumference}`} />
    </svg>
  );
}

export function UsageMeter({
  meter,
  free,
  balanceSen,
  lowCredits,
  freeToday,
  isDesktop,
  t,
}: {
  meter: ChatMeter;
  /** this user does not pay credits here: the chip shows tokens */
  free: boolean;
  balanceSen: number | null;
  /** the last message was refused for too few credits (402) */
  lowCredits: boolean;
  /** daily free messages of a paying user (null: none) */
  freeToday: FreeToday | null;
  isDesktop: boolean;
  t: ChatStrings;
}) {
  const [open, setOpen] = useState(false);
  const totalTokens = meter.promptTokens + meter.completionTokens;
  const chipText = lowCredits && balanceSen !== null
    ? formatCredits(balanceSen)
    : free ? `${formatTokens(totalTokens)} ${t.tokensShort}` : formatCredits(meter.creditsSen);
  const share = free || balanceSen === null ? 0 : meter.creditsSen / Math.max(1, meter.creditsSen + balanceSen);
  const last = meter.lastReply;

  return (
    <DockPopover
      isDesktop={isDesktop}
      open={open}
      onOpenChange={setOpen}
      title={t.chatUsage}
      className="text-xs"
      trigger={
        <Button
          variant="outline"
          size="sm"
          aria-label={`${t.chatUsage}: ${chipText}`}
          className={cn(
            // a 44 px tap target on a phone, like the header buttons (N14)
            "h-7 gap-1 px-2 text-[11px] font-medium tabular-nums text-muted-foreground max-sm:h-11 max-sm:min-w-11",
            lowCredits && "border-destructive/40 bg-destructive/5 text-destructive hover:text-destructive",
          )}
        >
          <MeterRing share={lowCredits ? 1 : share} />
          {chipText}
        </Button>
      }
    >
      <div className="flex flex-col gap-1.5 p-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{t.thisChat}</p>
        {!free && <Row label={t.creditsUsed} value={meter.creditsSen > 0 ? `${formatCredits(meter.creditsSen)} (${formatSen(meter.creditsSen)})` : formatCredits(0)} />}
        <Row
          label={t.tokens}
          value={totalTokens > 0 ? formatTokenCount(totalTokens) : "—"}
          detail={totalTokens > 0 ? fillText(t.tokensSplit, { in: formatTokenCount(meter.promptTokens), out: formatTokenCount(meter.completionTokens) }) : undefined}
        />
        <Row label={t.messagesLabel} value={String(meter.replies)} detail={meter.models.length > 0 ? `${t.modelsLabel}: ${meter.models.join(", ")}` : undefined} />
        {last && (
          <Row
            label={t.lastReply}
            value={`${formatTokenCount(last.totalTokens)} ${t.tokensShort}${last.creditsSen !== null ? ` · ${formatCredits(last.creditsSen)}` : ""}`}
          />
        )}
      </div>
      <Separator />
      <div className="flex flex-col gap-1.5 p-3">
        {free ? (
          <Row label={t.providerCost} value={meter.costUsd > 0 ? `≈ ${formatUsd(meter.costUsd)}` : "—"} />
        ) : (
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">{t.balance}</span>
            <span className="flex items-center gap-2">
              <span className={cn("font-medium tabular-nums", lowCredits && "text-destructive")}>{balanceSen !== null ? formatSen(balanceSen) : "—"}</span>
              <Link href="/account/credits" onClick={() => setOpen(false)} className="inline-flex items-center gap-0.5 font-medium text-bronze-dark hover:underline max-sm:min-h-11">
                {t.topUp} <ArrowRight className="size-3" aria-hidden />
              </Link>
            </span>
          </div>
        )}
        {!free && freeToday && (
          <div className="flex flex-col gap-0.5">
            <p className={cn("text-[11px] text-muted-foreground", freeToday.left > 0 && "text-emerald-700")}>
              {fillText(t.freeToday, { left: freeToday.left, total: freeToday.total })}
            </p>
            {/* G17: users abroad see when the count starts again, in Malaysia time */}
            <p className="text-[11px] text-muted-foreground">{resetLine(t.resetsAt, freeToday.resetsAt)}</p>
          </div>
        )}
      </div>
    </DockPopover>
  );
}

function Row({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right">
        <span className="block font-medium tabular-nums">{value}</span>
        {detail && <span className="block text-[11px] text-muted-foreground">{detail}</span>}
      </span>
    </div>
  );
}
