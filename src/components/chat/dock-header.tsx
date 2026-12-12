"use client";

/**
 * Dock header (DESIGN D1/D2), left to right: icon + assistant name with the model selector as its
 * subtitle; context meter chip; New chat; History; More (language, clear history, help); Close.
 * On desktop the header is the drag handle.
 */
import { History, Plus, Sparkles, X } from "lucide-react";
import type { AssistantModelOption, ModelChoice } from "@/lib/ai/assistants/types";
import type { ChatLanguage, ChatStrings } from "@/lib/chat/chat-i18n";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/core/utils";
import type { ChatMeter } from "./chat-usage";
import { DockMenu } from "./dock-menu";
import { HEADER_BUTTON } from "./dock-styles";
import { ModelPicker } from "./model-picker";
import { UsageMeter, type FreeToday } from "./usage-meter";

export type DockHeaderProps = {
  assistantName: string;
  models: AssistantModelOption[];
  model: ModelChoice;
  onModelChange: (choice: ModelChoice) => void;
  /** this user does not pay credits on this assistant */
  free: boolean;
  meter: ChatMeter;
  balanceSen: number | null;
  lowCredits: boolean;
  /** daily free messages of a paying user (null: none) */
  freeToday: FreeToday | null;
  historyOpen: boolean;
  onToggleHistory: () => void;
  onNewChat: () => void;
  onClose: () => void;
  toolTitles: string[];
  language: ChatLanguage;
  onLanguage: (language: ChatLanguage) => void;
  onClearHistory: () => void;
  isDesktop: boolean;
  /** pointer handlers that drag the floating window (desktop) */
  dragHandlers?: React.HTMLAttributes<HTMLDivElement>;
  t: ChatStrings;
};

export function DockHeader(props: DockHeaderProps) {
  const { assistantName, models, model, onModelChange, free, meter, balanceSen, lowCredits, historyOpen, onToggleHistory, onNewChat, onClose, isDesktop, dragHandlers, t } = props;
  return (
    <div
      className={cn("@container/header flex h-13 shrink-0 items-center gap-2 border-b bg-background/60 px-3 backdrop-blur max-sm:h-14 max-sm:px-2", isDesktop && "cursor-move touch-none")}
      {...dragHandlers}
    >
      <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-bronze-50 max-sm:hidden @max-[380px]/header:hidden" aria-hidden>
        <Sparkles className="size-4 text-bronze-dark" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5 cursor-auto">
        <h2 title={assistantName} className="max-w-full truncate font-sans text-sm font-semibold leading-tight tracking-normal">{assistantName}</h2>
        <ModelPicker models={models} value={model} onChange={onModelChange} free={free} isDesktop={isDesktop} t={t} />
      </div>

      <div className="flex shrink-0 items-center gap-0.5 max-sm:gap-0">
        <UsageMeter meter={meter} free={free} balanceSen={balanceSen} lowCredits={lowCredits} freeToday={props.freeToday} isDesktop={isDesktop} t={t} />
        <Button variant="ghost" size="icon" className={HEADER_BUTTON} aria-label={t.newChat} title={t.newChat} onClick={onNewChat}>
          <Plus className="size-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className={cn(HEADER_BUTTON, historyOpen && "bg-muted text-foreground")}
          aria-label={t.history}
          title={t.history}
          aria-pressed={historyOpen}
          onClick={onToggleHistory}
        >
          <History className="size-4" />
        </Button>
        <DockMenu
          assistantName={assistantName}
          toolTitles={props.toolTitles}
          language={props.language}
          onLanguage={props.onLanguage}
          onClearHistory={props.onClearHistory}
          t={t}
        />
        <Button variant="ghost" size="icon" className={HEADER_BUTTON} aria-label={t.close} title={t.close} onClick={onClose}>
          <X className="size-4" />
        </Button>
      </div>
    </div>
  );
}
