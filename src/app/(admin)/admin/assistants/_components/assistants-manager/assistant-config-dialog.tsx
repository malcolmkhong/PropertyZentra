"use client";

/**
 * Editor for one assistant: a dialog on desktop, a full-screen page on mobile, with the tabs General,
 * Models & prices, Tools and Behaviour. Validates with the server's limits before saving and jumps
 * to the first tab with a problem; closing with unsaved changes asks first.
 */
import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FormErrorBanner } from "@/components/admin/form-field";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ASSISTANT_PLACES } from "@/lib/ai/assistants/defaults";
import { assistantUsersExempt, exemptPriceLabel, type AdminAssistantView, type AdminModelChoice, type AssistantFieldError, type AssistantProfilePatch } from "@/lib/ai/assistants/types";
import { formatDateTime } from "@/lib/core/format";
import {
  draftFromProfile, patchFromDraft, tabForField, validateDraft,
  type AssistantDraft, type EditorTab,
} from "./assistants-types";
import { BehaviourTab } from "./behaviour-tab";
import { GeneralTab } from "./general-tab";
import { ModelsTab } from "./models-tab";
import { ToolsTab } from "./tools-tab";

const TABS: { id: EditorTab; label: string; short: string }[] = [
  { id: "general", label: "General", short: "General" },
  { id: "models", label: "Models & prices", short: "Models" },
  { id: "tools", label: "Tools", short: "Tools" },
  { id: "behaviour", label: "Behaviour", short: "Behaviour" },
];

export function AssistantConfigDialog({
  view,
  choices,
  exemptRoles,
  saving,
  saveError,
  saveFieldErrors,
  onSave,
  onClose,
}: {
  /** the assistant being edited; mount with `key={profile.key}` so the draft resets per assistant */
  view: AdminAssistantView;
  choices: AdminModelChoice[];
  /** roles exempt from credits (Settings → Credits & payments) */
  exemptRoles: string[];
  saving: boolean;
  /** message of a failed save (from the server) */
  saveError: string | null;
  /** field errors of the failed save (from the server): shown on their fields until the draft changes */
  saveFieldErrors: AssistantFieldError[];
  onSave: (patch: AssistantProfilePatch) => void;
  onClose: () => void;
}) {
  const { profile } = view;
  const initial = useMemo(() => draftFromProfile(profile), [profile]);
  const [draft, setDraft] = useState<AssistantDraft>(initial);
  const [tab, setTab] = useState<EditorTab>("general");
  // errors are shown after the first save attempt, then follow every edit
  const [showErrors, setShowErrors] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  /** the draft sent with the last save: the server's field errors belong to it */
  const [submitted, setSubmitted] = useState<AssistantDraft | null>(null);

  const errors: AssistantFieldError[] = useMemo(() => {
    const local = showErrors ? validateDraft(profile, draft) : [];
    const server = draft === submitted ? saveFieldErrors.filter((error) => !local.some((known) => known.field === error.field)) : [];
    return [...local, ...server];
  }, [showErrors, profile, draft, submitted, saveFieldErrors]);

  // a refused save: open the tab of the first field the server named (adjusted while rendering, once per refusal)
  const [shownFieldErrors, setShownFieldErrors] = useState(saveFieldErrors);
  if (shownFieldErrors !== saveFieldErrors) {
    setShownFieldErrors(saveFieldErrors);
    if (saveFieldErrors.length > 0) setTab(tabForField(saveFieldErrors[0].field));
  }
  const errorTabs = new Set(errors.map((error) => tabForField(error.field)));
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);

  const update = (patch: Partial<AssistantDraft>) => setDraft((current) => ({ ...current, ...patch }));

  function save() {
    // empty suggested-question rows are dropped, not reported
    const cleaned = { ...draft, starters: draft.starters.filter((starter) => starter.trim()) };
    setDraft(cleaned);
    setSubmitted(cleaned);
    setShowErrors(true);
    const problems = validateDraft(profile, cleaned);
    if (problems.length > 0) {
      setTab(tabForField(problems[0].field));
      return;
    }
    onSave(patchFromDraft(cleaned));
  }

  function requestClose() {
    if (saving) return;
    if (dirty) setConfirmDiscard(true);
    else onClose();
  }

  return (
    <>
      <Dialog open onOpenChange={(open) => { if (!open) requestClose(); }}>
        <DialogContent className="flex h-[min(780px,90vh)] flex-col gap-0 p-0 sm:max-w-4xl max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:max-h-none max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none max-sm:border-0">
          <DialogHeader className="gap-1 border-b px-4 pb-3 pt-4 text-left sm:px-6">
            <DialogTitle className="pr-8 font-serif">Configure · {profile.name}</DialogTitle>
            <DialogDescription className="text-xs">
              {ASSISTANT_PLACES[profile.key]}. Changes apply from the next message; chats already running are not affected.
            </DialogDescription>
          </DialogHeader>

          <Tabs value={tab} onValueChange={(value) => setTab(value as EditorTab)} className="flex min-h-0 flex-1 flex-col gap-0">
            <div className="border-b px-4 py-2 sm:px-6">
              <TabsList className="grid w-full grid-cols-4 sm:w-fit">
                {TABS.map((item) => (
                  <TabsTrigger key={item.id} value={item.id} className="relative px-2 text-xs sm:px-3 sm:text-sm">
                    <span className="sm:hidden">{item.short}</span>
                    <span className="hidden sm:inline">{item.label}</span>
                    {errorTabs.has(item.id) && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-destructive" aria-label="has errors" />}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-4 py-4 scrollbar-thin sm:px-6">
              <TabsContent value="general">
                <GeneralTab assistantKey={profile.key} draft={draft} update={update} errors={errors} />
              </TabsContent>
              <TabsContent value="models">
                <ModelsTab draft={draft} update={update} errors={errors} choices={choices} unavailable={view.unavailableModels} typicalTokens={view.typicalTokens} exemptNote={assistantUsersExempt(profile.key, exemptRoles) ? exemptPriceLabel([profile.key]) : undefined} />
              </TabsContent>
              <TabsContent value="tools">
                <ToolsTab draft={draft} update={update} errors={errors} tools={view.tools} />
              </TabsContent>
              <TabsContent value="behaviour">
                <BehaviourTab assistantKey={profile.key} draft={draft} update={update} errors={errors} />
              </TabsContent>
            </div>
          </Tabs>

          <div className="grid gap-2 border-t px-4 py-3 sm:px-6">
            <FormErrorBanner message={errors.length > 0 ? `Fix ${errors.length === 1 ? "1 field" : `${errors.length} fields`} marked in red (tabs with a red dot).` : saveError} />
            <div className="flex items-center gap-2">
              <p className="mr-auto hidden text-[11px] text-muted-foreground sm:block">
                {profile.updatedAt ? `Last saved ${formatDateTime(profile.updatedAt)}${profile.updatedBy ? ` by ${profile.updatedBy}` : ""}` : "Shipped defaults — not changed yet"}
              </p>
              <Button variant="outline" className="flex-1 sm:flex-none" onClick={requestClose} disabled={saving}>Cancel</Button>
              <Button className="flex-1 sm:flex-none" onClick={save} disabled={saving || !dirty}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        title="Discard your changes?"
        description={`The changes to ${profile.name} have not been saved.`}
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        onConfirm={onClose}
      />
    </>
  );
}
