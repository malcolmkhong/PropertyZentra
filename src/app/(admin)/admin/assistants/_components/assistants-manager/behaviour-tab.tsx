"use client";

/**
 * Editor tab "Behaviour": on/off, extra instructions (house rules after the built-in persona), loop
 * limits, when changes need the user's review, and whether replies cost credits.
 */
import Link from "next/link";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/core/utils";
import { FormField } from "@/components/admin/form-field";
import { ASSISTANT_LIMITS, type AssistantFieldError, type AssistantKey, type ConfirmChanges } from "@/lib/ai/assistants/types";
import { maxStepsFor } from "@/lib/ai/assistants/profiles";
import { AI_PERMISSIONS_SETTINGS_HREF, CREDITS_SETTINGS_HREF, fieldError, type AssistantDraft } from "./assistants-types";
import { FieldMessage } from "./field-message";

const TIME_BUDGET_OPTIONS = [30, 45, 60, 90, 120, 150, 180, 200, 240];

const CONFIRM_OPTIONS: { value: ConfirmChanges; label: string; hint: string }[] = [
  { value: "always", label: "Always", hint: "Every change is shown as a review card first; nothing happens until the user confirms or submits it." },
  { value: "when_required", label: "Only when the permission matrix requires approval", hint: "Changes the matrix allows run at once; the rest wait for approval." },
];

/** A switch row: label + hint on the left, switch on the right. */
function SwitchRow({ id, label, hint, checked, onChange }: { id: string; label: string; hint: React.ReactNode; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-md border px-3 py-2.5">
      <div className="min-w-0">
        <Label htmlFor={id} className="text-sm">{label}</Label>
        <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{hint}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} className="mt-0.5 data-[state=checked]:bg-bronze" />
    </div>
  );
}

export function BehaviourTab({
  assistantKey,
  draft,
  update,
  errors,
}: {
  assistantKey: AssistantKey;
  draft: AssistantDraft;
  update: (patch: Partial<AssistantDraft>) => void;
  errors: AssistantFieldError[];
}) {
  const L = ASSISTANT_LIMITS;
  const stepsMax = maxStepsFor(assistantKey);
  const steps = Array.from({ length: stepsMax }, (_, index) => index + 1);
  // the limit is shown while typing; after Save the validator's (or the server's) message takes over
  const instructionsLength = draft.instructions.trim().length;
  const instructionsTooLong = instructionsLength > L.instructionsMax;
  const instructionsError = fieldError(errors, "instructions")
    ?? (instructionsTooLong ? `Extra instructions must be at most ${L.instructionsMax.toLocaleString("en-MY")} characters — remove ${(instructionsLength - L.instructionsMax).toLocaleString("en-MY")}.` : undefined);
  const timeOptions = TIME_BUDGET_OPTIONS.includes(draft.timeBudgetSec) ? TIME_BUDGET_OPTIONS : [...TIME_BUDGET_OPTIONS, draft.timeBudgetSec].sort((a, b) => a - b);
  return (
    <div className="grid gap-4">
      <SwitchRow
        id="assistant-enabled"
        label="Assistant on"
        hint="When off, the chat button is hidden where this assistant would appear. Chat history is kept."
        checked={draft.enabled}
        onChange={(enabled) => update({ enabled })}
      />

      <FormField label="Extra instructions" hint="House rules added after the built-in instructions, e.g. “Always quote prices in RM”. They cannot widen permissions or switch on tools.">
        {/* no maxLength: a longer paste is kept and reported, never cut silently (Q9) */}
        <Textarea
          rows={6}
          value={draft.instructions}
          placeholder="Optional"
          aria-invalid={Boolean(instructionsError)}
          onChange={(event) => update({ instructions: event.target.value })}
        />
        <div className="flex items-start justify-between gap-2">
          <FieldMessage message={instructionsError} />
          <span className={cn("ml-auto shrink-0 text-[11px] tabular-nums text-muted-foreground", instructionsTooLong && "font-medium text-destructive")}>
            {instructionsLength.toLocaleString("en-MY")} / {L.instructionsMax.toLocaleString("en-MY")}
          </span>
        </div>
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Max steps per message" hint={`1–${stepsMax}. More steps allow longer tasks but use more tokens.`}>
          <Select value={String(draft.maxSteps)} onValueChange={(value) => update({ maxSteps: Number(value) })}>
            <SelectTrigger className="w-full" aria-label="Max steps per message" aria-invalid={Boolean(fieldError(errors, "maxSteps"))}><SelectValue /></SelectTrigger>
            <SelectContent>
              {steps.map((count) => <SelectItem key={count} value={String(count)}>{count} {count === 1 ? "step" : "steps"}</SelectItem>)}
            </SelectContent>
          </Select>
          <FieldMessage message={fieldError(errors, "maxSteps")} />
        </FormField>
        <FormField label="Time limit per message" hint="The reply stops after this time and keeps the finished steps.">
          <Select value={String(draft.timeBudgetSec)} onValueChange={(value) => update({ timeBudgetSec: Number(value) })}>
            <SelectTrigger className="w-full" aria-label="Time limit per message" aria-invalid={Boolean(fieldError(errors, "timeBudgetSec"))}><SelectValue /></SelectTrigger>
            <SelectContent>
              {timeOptions.map((seconds) => <SelectItem key={seconds} value={String(seconds)}>{seconds} s</SelectItem>)}
            </SelectContent>
          </Select>
          <FieldMessage message={fieldError(errors, "timeBudgetSec")} />
        </FormField>
      </div>

      <div className="grid gap-2">
        <Label className="text-xs">Ask before every change</Label>
        <RadioGroup value={draft.confirmChanges} onValueChange={(value) => update({ confirmChanges: value as ConfirmChanges })} className="gap-2">
          {CONFIRM_OPTIONS.map((option) => (
            <label key={option.value} htmlFor={`confirm-${option.value}`} className="flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2.5">
              <RadioGroupItem id={`confirm-${option.value}`} value={option.value} className="mt-0.5" />
              <span className="min-w-0">
                <span className="block text-sm">{option.label}</span>
                <span className="block text-[11px] leading-snug text-muted-foreground">{option.hint}</span>
              </span>
            </label>
          ))}
        </RadioGroup>
        <p className="text-[11px] text-muted-foreground">
          Which actions need approval is set once for all assistants in{" "}
          <Link href={AI_PERMISSIONS_SETTINGS_HREF} className="font-medium text-bronze-dark underline-offset-2 hover:underline">Settings → AI permissions</Link>.
        </p>
      </div>

      <SwitchRow
        id="assistant-charge"
        label="Charge credits"
        hint={
          <>
            Replies cost tokens ÷ 1,000 × the model&apos;s price (at least 1 sen). Users with an exempt role in{" "}
            <Link href={CREDITS_SETTINGS_HREF} className="font-medium text-bronze-dark underline-offset-2 hover:underline">Settings → Credits</Link> never pay.
          </>
        }
        checked={draft.chargeCredits}
        onChange={(chargeCredits) => update({ chargeCredits })}
      />
    </div>
  );
}
