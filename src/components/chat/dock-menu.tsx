"use client";

/**
 * "More" menu of the dock header (DESIGN D1): language, clear this assistant's history (asks
 * first — F15) and what this assistant can do.
 */
import { useState } from "react";
import { Eraser, HelpCircle, Languages, MoreHorizontal } from "lucide-react";
import { CHAT_LANGUAGES, fillText, type ChatLanguage, type ChatStrings } from "@/lib/chat/chat-i18n";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { HEADER_BUTTON } from "./dock-styles";

export function DockMenu({ assistantName, toolTitles, language, onLanguage, onClearHistory, t }: {
  assistantName: string;
  /** what this assistant can do (its tools, by title) */
  toolTitles: string[];
  language: ChatLanguage;
  onLanguage: (language: ChatLanguage) => void;
  onClearHistory: () => void;
  t: ChatStrings;
}) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className={HEADER_BUTTON} aria-label={t.more}>
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Languages className="size-3.5" aria-hidden /> {t.language}
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup value={language} onValueChange={(value) => onLanguage(value as ChatLanguage)}>
            {CHAT_LANGUAGES.map((option) => (
              <DropdownMenuRadioItem key={option.value} value={option.value} className="max-sm:min-h-11">{option.name}</DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="max-sm:min-h-11" onSelect={() => setHelpOpen(true)}>
            <HelpCircle /> {t.assistantHelp}
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" className="max-sm:min-h-11" onSelect={() => setConfirmClear(true)}>
            <Eraser /> {t.clearHistoryMenu}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={confirmClear} onOpenChange={setConfirmClear}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.clearHistoryTitle}</AlertDialogTitle>
            <AlertDialogDescription>{fillText(t.clearHistoryBody, { name: assistantName })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.cancel}</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90" onClick={onClearHistory}>{t.clearHistory}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent className="max-h-[80dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif">{fillText(t.helpTitle, { name: assistantName })}</DialogTitle>
            <DialogDescription>{t.helpIntro}</DialogDescription>
          </DialogHeader>
          <ul className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
            {toolTitles.map((title) => (
              <li key={title} className="flex gap-1.5 before:mt-2 before:size-1 before:shrink-0 before:rounded-full before:bg-bronze">{title}</li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
