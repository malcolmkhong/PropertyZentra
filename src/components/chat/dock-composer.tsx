"use client";

/**
 * Message box of the dock: attach a small text file, a length counter once the message gets long,
 * and Send — which becomes Stop while a reply is being worked on (DESIGN D6, F25), and counts down
 * ("Wait 2s") when a message follows the last one too quickly (G15).
 */
import { forwardRef, useEffect, useState } from "react";
import { ArrowUp, Paperclip, Square, X } from "lucide-react";
import { toast } from "sonner";
import { PromptInput, PromptInputTextarea, PromptInputActions, PromptInputAction } from "@/components/ui/prompt-input";
import { FileUpload, FileUploadTrigger, FileUploadContent } from "@/components/ui/file-upload";
import { Button } from "@/components/ui/button";
import { CHAT_MESSAGE_MAX_LENGTH, fillText, type ChatStrings } from "@/lib/chat/chat-i18n";
import { cn } from "@/lib/core/utils";
import type { Attachment } from "./chat-types";
import { BRONZE_BUTTON } from "./dock-styles";

/** The counter shows from this length on. */
const COUNTER_FROM = 6000;
const ATTACHMENT_MAX_BYTES = 8 * 1024;

/** Whole seconds left until `until` (0 once it has passed), ticking while there are any. */
export function useSecondsLeft(until: number | null): number {
  // the clock is read while rendering; the interval only asks for a new render while time is left
  const [, setTick] = useState(0);
  const left = until ? Math.max(0, Math.ceil((until - Date.now()) / 1000)) : 0;
  useEffect(() => {
    if (!until || until <= Date.now()) return;
    const timer = setInterval(() => {
      setTick((tick) => tick + 1);
      if (Date.now() >= until) clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, [until]);
  return left;
}

export const DockComposer = forwardRef<HTMLDivElement, {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  sending: boolean;
  attachment: Attachment;
  onAttachment: (attachment: Attachment) => void;
  placeholder: string;
  /** Send waits until this time (ms): the last message went out moments ago */
  waitUntil?: number | null;
  t: ChatStrings;
}>(function DockComposer({ value, onChange, onSend, onStop, sending, attachment, onAttachment, placeholder, waitUntil = null, t }, ref) {
  const waitSeconds = useSecondsLeft(waitUntil);
  const waiting = !sending && waitSeconds > 0;
  const waitLabel = fillText(t.sendWaitLabel, { s: waitSeconds });
  const length = value.length + (attachment ? attachment.text.length : 0);

  function attachFile(file: File) {
    if (!/\.(txt|csv|json|md)$/i.test(file.name)) { toast.error(t.fileUnsupported); return; }
    if (file.size > ATTACHMENT_MAX_BYTES) { toast.error(t.fileTooLarge); return; }
    const reader = new FileReader();
    reader.onload = () => {
      onAttachment({ name: file.name, text: String(reader.result ?? "").slice(0, 8000) });
      toast.success(`${t.attached}: ${file.name}`);
    };
    reader.readAsText(file);
  }

  return (
    <div ref={ref} className="shrink-0 border-t bg-background/60 p-2 max-sm:pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      {attachment && (
        <div className="mb-1.5 flex items-center gap-1.5 rounded-md border bg-muted/50 px-2 py-1 text-[11px] text-muted-foreground">
          <Paperclip className="size-3" aria-hidden /> {t.attached}: <span className="max-w-[180px] truncate font-medium">{attachment.name}</span>
          <button type="button" className="ml-auto rounded p-0.5 hover:bg-muted" aria-label={t.cancel} onClick={() => onAttachment(null)}>
            <X className="size-3" />
          </button>
        </div>
      )}
      <PromptInput value={value} onValueChange={onChange} isLoading={sending} onSubmit={onSend}>
        {/* Enter sends (handled inside PromptInputTextarea); Shift+Enter inserts a new line */}
        <PromptInputTextarea placeholder={placeholder} aria-label={placeholder} className="max-h-28 min-h-[44px] text-sm" />
        <PromptInputActions className="justify-between pt-1">
          <FileUpload multiple={false} onFilesAdded={(files) => { if (files[0]) attachFile(files[0]); }}>
            {/* tooltip outside the trigger: the trigger's click must reach the button, not the tooltip root */}
            <PromptInputAction tooltip={t.attachFile}>
              <FileUploadTrigger asChild>
                <Button type="button" variant="ghost" size="icon" className="size-8 rounded-full text-muted-foreground max-sm:size-11" aria-label={t.attachFile}>
                  <Paperclip className="size-4" />
                </Button>
              </FileUploadTrigger>
            </PromptInputAction>
            <FileUploadContent>{t.attachFile}</FileUploadContent>
          </FileUpload>
          <div className="flex items-center gap-2">
            {length > COUNTER_FROM && (
              <span className={cn("text-[11px] tabular-nums text-muted-foreground", length > CHAT_MESSAGE_MAX_LENGTH && "font-medium text-destructive")}>
                {length.toLocaleString("en-MY")}/{CHAT_MESSAGE_MAX_LENGTH.toLocaleString("en-MY")}
              </span>
            )}
            {/* read out once while Send waits (screen readers) */}
            <span className="sr-only" aria-live="polite">{waiting ? waitLabel : ""}</span>
            <PromptInputAction tooltip={sending ? t.stop : waiting ? waitLabel : t.send}>
              <Button
                type="button"
                size="icon"
                className={cn("size-9 rounded-full max-sm:size-11", BRONZE_BUTTON, waiting && "w-auto min-w-9 px-2.5 text-xs tabular-nums")}
                aria-label={sending ? t.stop : waiting ? waitLabel : t.send}
                aria-disabled={waiting || undefined}
                // Send turns into Stop at once: the second click of a double-click on Send must not stop the turn (N12)
                onClick={(event) => (sending ? event.detail <= 1 && onStop() : !waiting && onSend())}
              >
                {sending ? <Square className="size-3.5 fill-current" /> : waiting ? fillText(t.sendWait, { s: waitSeconds }) : <ArrowUp className="size-4" />}
              </Button>
            </PromptInputAction>
          </div>
        </PromptInputActions>
      </PromptInput>
    </div>
  );
});
