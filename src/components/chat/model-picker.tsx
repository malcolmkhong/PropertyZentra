"use client";

/**
 * Model selector under the assistant's name (DESIGN D5 + owner decision 5): Auto (when more than
 * one model is allowed) and the models the admin allowed for this assistant, each with its price
 * per 1,000 tokens and an estimate per question — or, for a user who pays nothing here (exempt role,
 * credits off: NEW1), only the typical tokens per question. With a single model it is plain text. On a phone the
 * trigger is 44 px tall (negative margins keep the header height, N14).
 */
import { useState } from "react";
import { Check, ChevronDown, Sparkles } from "lucide-react";
import { AUTO_MODEL, type AssistantModelOption, type ModelChoice } from "@/lib/ai/assistants/types";
import { fillText, type ChatStrings } from "@/lib/chat/chat-i18n";
import { Command, CommandGroup, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { cn } from "@/lib/core/utils";
import { formatCredits, formatTokens } from "@/lib/core/format";
import { DockPopover } from "./dock-popover";

/** "MiniMax-M2" from "minimax:MiniMax-M2". */
function providerModelId(option: AssistantModelOption): string {
  return option.ref.split(":").slice(1).join(":") || option.ref;
}

/** Trigger text: "MiniMax-M2 · Fast", or "Auto". */
export function modelChoiceLabel(choice: ModelChoice, models: AssistantModelOption[], t: ChatStrings): string {
  if (choice === AUTO_MODEL) return t.modelAuto;
  const option = models.find((model) => model.ref === choice);
  return option ? `${providerModelId(option)} · ${option.label}` : choice;
}

export function ModelPicker({
  models,
  value,
  onChange,
  free,
  isDesktop,
  t,
}: {
  models: AssistantModelOption[];
  value: ModelChoice;
  onChange: (choice: ModelChoice) => void;
  /** the user does not pay credits on this assistant (exempt role, credits off): no prices, tokens only */
  free: boolean;
  isDesktop: boolean;
  t: ChatStrings;
}) {
  const [open, setOpen] = useState(false);
  const label = modelChoiceLabel(value, models, t);
  if (models.length === 0) return null;
  if (models.length === 1) return <p className="truncate text-[11px] leading-tight text-muted-foreground">{label}</p>;

  const prices = models.map((model) => model.priceSenPer1k);
  const autoPrice = Math.min(...prices) === Math.max(...prices)
    ? formatCredits(prices[0])
    : `${Math.min(...prices)}–${formatCredits(Math.max(...prices))}`;
  const choose = (choice: ModelChoice) => {
    setOpen(false);
    if (choice !== value) onChange(choice);
  };

  return (
    <DockPopover
      isDesktop={isDesktop}
      open={open}
      onOpenChange={setOpen}
      title={t.model}
      trigger={
        <button
          type="button"
          aria-label={`${t.model}: ${label}`}
          className="-mx-1 flex max-w-full items-center gap-0.5 rounded px-1 text-[11px] leading-tight text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:-my-2.5 max-sm:min-h-11"
        >
          <span className="truncate">{label}</span>
          <ChevronDown className="size-3 shrink-0" aria-hidden />
        </button>
      }
    >
      <Command className="bg-transparent" defaultValue={value}>
        <CommandList className="max-h-[min(55dvh,20rem)]">
          <CommandGroup>
            <ModelItem
              value={AUTO_MODEL}
              selected={value === AUTO_MODEL}
              onSelect={choose}
              title={<span className="flex items-center gap-1"><Sparkles className="size-3 text-bronze" aria-hidden />{t.modelAuto}</span>}
              detail={t.modelAutoNote}
              price={free ? undefined : fillText(t.per1kTokens, { price: autoPrice })}
            />
            {models.map((model) => (
              <ModelItem
                key={model.ref}
                value={model.ref}
                selected={value === model.ref}
                onSelect={choose}
                title={<>{model.label} <span className="font-normal text-muted-foreground">{providerModelId(model)}</span></>}
                detail={model.note}
                price={free
                  ? model.estimateTokens ? fillText(t.perQuestion, { amount: fillText(t.tokensAmount, { count: formatTokens(model.estimateTokens) }) }) : undefined
                  : `${fillText(t.per1kTokens, { price: formatCredits(model.priceSenPer1k) })} · ${fillText(t.perQuestion, { amount: formatCredits(model.estimateSen) })}`}
              />
            ))}
          </CommandGroup>
        </CommandList>
        <CommandSeparator />
        <p className="shrink-0 px-3 py-2 text-[11px] text-muted-foreground">
          {free ? t.freeForYou : t.pricesFooter}
        </p>
      </Command>
    </DockPopover>
  );
}

function ModelItem({ value, selected, onSelect, title, detail, price }: {
  value: ModelChoice;
  selected: boolean;
  onSelect: (choice: ModelChoice) => void;
  title: React.ReactNode;
  detail?: string;
  price?: string;
}) {
  return (
    <CommandItem value={value} onSelect={() => onSelect(value)} className="items-start gap-2 py-2 max-sm:min-h-11" data-checked={selected || undefined}>
      <Check className={cn("mt-0.5 size-3.5 shrink-0 text-bronze-dark", !selected && "invisible")} aria-hidden />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium">{title}</span>
        {detail && <span className="text-[11px] leading-snug text-muted-foreground">{detail}</span>}
        {price && <span className="text-[11px] text-muted-foreground">{price}</span>}
      </span>
    </CommandItem>
  );
}
