"use client";

/**
 * The form of one write tool from the field catalog (fields.ts): its inputs, the "Review change"
 * button, busy state and the gate's error inline. Used by the action-form block and by blocks
 * that open the same form in place (listing-cards "Book a viewing" / "Enquire"); the caller sends
 * the arguments (`propose`) and decides what a successful submit shows.
 */
import { useId, useState } from "react";
import { PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { BRONZE_BUTTON } from "@/components/chat/dock-styles";
import { fillText, type ChatLanguage } from "@/lib/chat/chat-i18n";
import { genuiStrings } from "@/lib/genui/i18n";
import type { BlockActionOutcome } from "@/lib/genui/types";
import { cn } from "@/lib/core/utils";
import { choiceLabel, dateTimeWindow, formTool, type FormField, type FormToolName } from "./fields";
import { ListingField } from "./listing-field";
import { outcomeErrorText } from "./outcome";
import { ACTION_FORM_TEXT, formValues, missingField } from "./spec";

const INPUT_CLASS = "h-9 text-sm max-sm:h-11";

type FieldInputProps = { field: FormField; id: string; value: string; disabled: boolean; lang: ChatLanguage; now: number; onChange: (value: string) => void };

function FieldInput({ field, id, value, disabled, lang, now, onChange }: FieldInputProps) {
  const text = ACTION_FORM_TEXT[lang];
  const common = { id, name: field.name, disabled, required: field.required, "aria-required": field.required };
  if (field.type === "textarea") {
    const counterId = `${id}-count`;
    const short = field.minLength !== undefined && value.trim().length < field.minLength;
    return (
      <>
        <Textarea {...common} rows={3} minLength={field.minLength} maxLength={field.maxLength} aria-describedby={field.maxLength ? counterId : undefined} value={value} onChange={(event) => onChange(event.target.value)} className="text-sm" />
        {field.maxLength !== undefined && (
          <span id={counterId} aria-live="polite" className="self-end text-[10px] tabular-nums text-muted-foreground">
            {short ? `${fillText(text.atLeast, { n: field.minLength! })} · ` : ""}{value.length} / {field.maxLength}
          </span>
        )}
      </>
    );
  }
  if (field.type === "select") {
    return (
      <select
        {...common}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cn(INPUT_CLASS, "w-full rounded-md border border-input bg-transparent px-2 shadow-xs focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50")}
      >
        <option value="">{text.choose}</option>
        {field.choices?.map((choice) => <option key={choice} value={choice}>{choiceLabel(choice)}</option>)}
      </select>
    );
  }
  if (field.type === "listing") {
    return <ListingField id={id} name={field.name} value={value} required={field.required} disabled={disabled} maxLength={field.maxLength} lang={lang} className={INPUT_CLASS} onChange={onChange} />;
  }
  const range = dateTimeWindow(field, now);
  const type = field.type === "datetime" ? "datetime-local" : field.type;
  return (
    <Input
      {...common}
      type={type}
      inputMode={field.type === "number" ? "decimal" : undefined}
      maxLength={field.maxLength}
      min={range?.min}
      max={range?.max}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={INPUT_CLASS}
    />
  );
}

export type ToolFormProps = {
  tool: FormToolName;
  /** prefilled values (hidden fields included: they are sent with the submit) */
  initial: Record<string, string | number | boolean>;
  lang: ChatLanguage;
  readOnly?: boolean;
  /** heading of the form (none in compact mode when omitted) */
  title?: string;
  /** in a card: no frame, smaller heading, a Cancel button next to the submit */
  compact?: boolean;
  /** sends the tool's arguments through the gate; the form shows the failure reason */
  onSubmit: (args: Record<string, string | number>) => Promise<BlockActionOutcome>;
  onCancel?: () => void;
  cancelLabel?: string;
};

export function ToolForm({ tool, initial, lang, readOnly = false, title, compact = false, onSubmit, onCancel, cancelLabel }: ToolFormProps) {
  const text = ACTION_FORM_TEXT[lang];
  const definition = formTool(tool);
  const baseId = useId();
  const [now] = useState(() => Date.now());
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(initial).map(([key, value]) => [key, String(value)])));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!definition) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const args = formValues(tool, values);
    const missing = missingField(tool, args);
    if (missing) return setError(missing.reason === "tooShort" ? fillText(text.tooShort, { label: missing.field.label[lang], n: missing.field.minLength ?? 0 }) : text.fillRequired);
    setBusy(true);
    setError(null);
    try {
      setError(outcomeErrorText(await onSubmit({ ...(definition.fixed ?? {}), ...args }), lang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} aria-label={title ?? text.titles[tool]} className={cn("@container flex w-full min-w-0 flex-col", compact ? "gap-2 rounded-md border border-dashed p-2" : "gap-3 rounded-lg border bg-card p-3")}>
      {title && (
        <p className={cn("flex items-center gap-1.5 font-medium", compact ? "text-xs" : "text-sm")}>
          <PenLine className="size-3.5 text-bronze-dark" aria-hidden />
          {title}
        </p>
      )}
      <div className="grid gap-x-3 gap-y-2 @[420px]:grid-cols-2">
        {definition.fields.filter((field) => field.type !== "hidden").map((field) => {
          const id = `${baseId}-${field.name}`;
          return (
            <div key={field.name} className={cn("flex min-w-0 flex-col gap-1", field.type === "textarea" && "@[420px]:col-span-2")}>
              <Label htmlFor={id} className="text-xs text-muted-foreground">
                {field.label[lang]}
                {field.required && <span className="text-[10px] font-normal"> · {text.required}</span>}
              </Label>
              <FieldInput field={field} id={id} value={values[field.name] ?? ""} disabled={readOnly || busy} lang={lang} now={now} onChange={(value) => setValues((current) => ({ ...current, [field.name]: value }))} />
            </div>
          );
        })}
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <div className="flex flex-wrap items-center gap-1.5">
        <Button type="submit" size="sm" disabled={readOnly || busy} aria-busy={busy} className={cn(BRONZE_BUTTON, onCancel ? "max-sm:h-11" : "w-full @[420px]:w-fit max-sm:h-11")}>
          {readOnly ? genuiStrings(lang).readOnly : genuiStrings(lang).reviewChange}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onCancel} className="text-xs max-sm:h-11">
            {cancelLabel}
          </Button>
        )}
      </div>
    </form>
  );
}
