"use client";

/**
 * "Welcome back" (G13): a signed-in member who opens the dock with an earlier chat is asked first —
 * continue the last chat (its title shown) or start a new one (the usual greeting and starters).
 * Not for visitors (there is no visitor AI yet).
 */
import { History, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ChatStrings } from "@/lib/chat/chat-i18n";
import { cn } from "@/lib/core/utils";
import { BRONZE_BUTTON } from "./dock-styles";

export type WelcomeBackOffer = { title: string; onContinue: () => void; onStartNew: () => void };

export function WelcomeBack({ offer, t }: { offer: WelcomeBackOffer; t: ChatStrings }) {
  return (
    <section aria-labelledby="dock-welcome-back" className="flex w-full max-w-[320px] flex-col items-center gap-3 text-center">
      <h3 id="dock-welcome-back" className="text-balance font-serif text-lg leading-snug">{t.welcomeBack}</h3>
      <div className="flex w-full flex-col gap-2">
        <Button type="button" className={cn("h-auto min-h-10 flex-col gap-0.5 py-2 max-sm:min-h-11", BRONZE_BUTTON)} onClick={offer.onContinue}>
          <span className="inline-flex items-center gap-1.5 font-medium"><History className="size-4" aria-hidden />{t.continueLast}</span>
          {offer.title && <span className="max-w-full truncate text-[11px] font-normal text-white/85">{offer.title}</span>}
        </Button>
        <Button type="button" variant="outline" className="min-h-10 max-sm:min-h-11" onClick={offer.onStartNew}>
          <Plus className="size-4" aria-hidden />{t.startNew}
        </Button>
      </div>
    </section>
  );
}
