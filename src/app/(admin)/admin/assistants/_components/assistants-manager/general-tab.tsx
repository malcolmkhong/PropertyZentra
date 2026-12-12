"use client";

/** Editor tab "General": display name, greeting and up to 4 suggested questions. */
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/admin/form-field";
import { ASSISTANT_GREETING_HINTS } from "@/lib/ai/assistants/defaults";
import { ASSISTANT_LIMITS, type AssistantFieldError, type AssistantKey } from "@/lib/ai/assistants/types";
import { fieldError, type AssistantDraft } from "./assistants-types";
import { FieldMessage } from "./field-message";

export function GeneralTab({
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
  const setStarter = (index: number, value: string) => update({ starters: draft.starters.map((starter, i) => (i === index ? value : starter)) });
  return (
    <div className="grid gap-4">
      <FormField label="Display name" required hint="Shown in the chat window header. Users see this name, not the role.">
        <Input
          value={draft.name}
          maxLength={L.nameMax}
          onChange={(event) => update({ name: event.target.value })}
          aria-invalid={Boolean(fieldError(errors, "name"))}
        />
        <FieldMessage message={fieldError(errors, "name")} />
      </FormField>

      <FormField label="Greeting" hint="The heading of an empty chat. Leave empty to use the built-in greeting in the user's language (English, 中文, Bahasa Melayu).">
        <Input
          value={draft.greeting}
          placeholder={ASSISTANT_GREETING_HINTS[assistantKey]}
          maxLength={L.greetingMax}
          onChange={(event) => update({ greeting: event.target.value })}
          aria-invalid={Boolean(fieldError(errors, "greeting"))}
        />
        <FieldMessage message={fieldError(errors, "greeting")} />
      </FormField>

      <FormField label={`Suggested questions (${draft.starters.length} of ${L.startersMax})`} hint="Shown as tappable chips in an empty chat. With none, users see the built-in suggestions in their language. Empty rows are dropped when you save.">
        <div className="grid gap-2">
          {draft.starters.map((starter, index) => (
            <div key={index} className="grid gap-1">
              <div className="flex items-center gap-1.5">
                <Input
                  value={starter}
                  maxLength={L.starterMax}
                  placeholder="e.g. How many enquiries are new this week?"
                  aria-label={`Suggested question ${index + 1}`}
                  aria-invalid={Boolean(fieldError(errors, `starters.${index}`))}
                  onChange={(event) => setStarter(index, event.target.value)}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 shrink-0"
                  aria-label={`Remove suggested question ${index + 1}`}
                  onClick={() => update({ starters: draft.starters.filter((_, i) => i !== index) })}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <FieldMessage message={fieldError(errors, `starters.${index}`)} />
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 w-fit"
            disabled={draft.starters.length >= L.startersMax}
            onClick={() => update({ starters: [...draft.starters, ""] })}
          >
            <Plus className="h-3.5 w-3.5" /> Add question
          </Button>
          <FieldMessage message={fieldError(errors, "starters")} />
        </div>
      </FormField>
    </div>
  );
}
