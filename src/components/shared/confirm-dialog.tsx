"use client";

/** Confirmation dialog (title, description, Cancel + confirm action) used before destructive or important actions. */
import { Loader2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

/**
 * Pass `pending` for async confirms: the dialog then stays open after confirm (close it yourself when
 * done), disables both buttons while pending and shows a spinner (with `pendingLabel` when given).
 * Without `pending` the dialog closes as soon as the action is clicked.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  trigger,
  title,
  titleClassName,
  description,
  children,
  confirmLabel = "Delete",
  pendingLabel,
  cancelLabel = "Cancel",
  destructive = true,
  pending,
  confirmDisabled,
  onConfirm,
}: {
  /** Controlled open state; omit (with `trigger`) to let the trigger manage it. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Element that opens the dialog (rendered via `asChild`). */
  trigger?: React.ReactNode;
  title: React.ReactNode;
  titleClassName?: string;
  description: React.ReactNode;
  /** Extra content between the description and the buttons (e.g. a reason field). */
  children?: React.ReactNode;
  confirmLabel?: string;
  pendingLabel?: string;
  cancelLabel?: string;
  /** Red confirm button (default); false keeps the primary button style. */
  destructive?: boolean;
  pending?: boolean;
  confirmDisabled?: boolean;
  onConfirm: () => void;
}) {
  const keepOpen = pending !== undefined;
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      {trigger && <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>}
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className={titleClassName}>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction
            onClick={(e) => {
              if (keepOpen) e.preventDefault();
              onConfirm();
            }}
            disabled={pending || confirmDisabled}
            className={destructive ? "bg-destructive text-white hover:bg-destructive/90" : undefined}
          >
            {pending && pendingLabel ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> {pendingLabel}
              </>
            ) : (
              <>
                {pending && <Loader2 className="h-4 w-4 animate-spin" />}
                {confirmLabel}
              </>
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
