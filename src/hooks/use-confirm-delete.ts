"use client";

import { useState } from "react";
import { toast } from "sonner";
import { apiJson, errorMessage } from "@/lib/core/api-client";

/**
 * Delete-with-confirmation flow for a list row: the row awaiting confirmation, a pending flag and the
 * DELETE request with success / error toasts. Pair with `ConfirmDialog` (`pending={deleting}`).
 */
export function useConfirmDelete<T>({
  url,
  successMessage,
  onDeleted,
}: {
  /** DELETE endpoint for the row. */
  url: (target: T) => string;
  successMessage: string;
  /** Runs after a successful delete (e.g. reload the current page). */
  onDeleted: () => void;
}) {
  const [target, setTarget] = useState<T | null>(null);
  const [deleting, setDeleting] = useState(false);

  const confirm = async () => {
    if (!target) return;
    setDeleting(true);
    try {
      await apiJson(url(target), { method: "DELETE" }, "Delete failed");
      toast.success(successMessage);
      setTarget(null);
      onDeleted();
    } catch (error) {
      toast.error(errorMessage(error, "Delete failed"));
      setTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return { target, setTarget, deleting, confirm };
}
