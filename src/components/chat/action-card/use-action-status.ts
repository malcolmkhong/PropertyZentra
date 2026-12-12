"use client";

/**
 * Live status of the dock's confirmation cards (DESIGN D3). The card always shows the stored
 * approval status, never an old flag inside the message: statuses come from the session read and
 * from GET /api/ai/chat/actions for the cards still waiting — every 10 s for 5 minutes, then every
 * 60 s while the dock is open, and at once when the window regains focus.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/lib/core/api-client";
import { CALENDAR_AI_TOOLS, dispatchCalendarChange } from "@/features/calendar/lib/calendar-events";
import type { ActionDecision, ActionProposal, ActionStatus } from "@/lib/ai/assistants/types";
import { decideAction, decideActions, fetchActionStatuses } from "../assistant-api";
import { FAST_POLL_MS, FAST_POLL_WINDOW_MS, SLOW_POLL_MS } from "../use-chat-session";

/** Status of a card before the server has said anything newer: the state written with the reply. */
export function initialStatus(proposal: ActionProposal): ActionStatus {
  return { id: proposal.approvalId, state: proposal.state, outcome: null, decidedBy: null, decidedAt: null, note: null };
}

/** A later read must not blank a secret the user has not copied yet (it is returned only once). */
function mergeStatus(previous: ActionStatus | undefined, next: ActionStatus): ActionStatus {
  return previous?.secret && !next.secret ? { ...next, secret: previous.secret } : next;
}

export function useActionStatuses({
  open,
  proposals,
  storedActions,
  onDecided,
}: {
  open: boolean;
  /** every card of the open conversation, including the reply being written */
  proposals: ActionProposal[];
  /** statuses as stored when the session was read */
  storedActions: Record<string, ActionStatus>;
  /** a card reached an outcome: its result message is posted into the chat */
  onDecided: () => void;
}) {
  const [live, setLive] = useState<Record<string, ActionStatus>>({});
  /** cards with a request of this dock in flight */
  const [requesting, setRequesting] = useState<ReadonlySet<string>>(new Set());
  /** cards another request is carrying out right now (`applying`): spinner until their state moves */
  const [applying, setApplying] = useState<ReadonlySet<string>>(new Set());
  const watchingSince = useRef(Date.now());
  /** ids with a request in flight, updated synchronously: a fast double-click sends one request (N12) */
  const inFlight = useRef<Set<string>>(new Set());

  const statuses = useMemo(() => {
    const merged: Record<string, ActionStatus> = {};
    for (const proposal of proposals) merged[proposal.approvalId] = initialStatus(proposal);
    for (const [id, status] of Object.entries(storedActions)) merged[id] = status;
    for (const [id, status] of Object.entries(live)) merged[id] = mergeStatus(merged[id], status);
    return merged;
  }, [proposals, storedActions, live]);

  const pendingIds = Object.values(statuses).filter((status) => status.state === "PENDING").map((status) => status.id);
  const waitingKey = [...new Set([...pendingIds, ...applying])].join(",");
  const busy = useMemo(() => new Set([...requesting, ...applying]), [requesting, applying]);

  const applyStatuses = useCallback((updates: ActionStatus[]) => {
    if (updates.length === 0) return;
    const stateBefore = (id: string) => statuses[id]?.state;
    const moved = updates.filter((update) => update.state !== stateBefore(update.id));
    const decided = moved.some((update) => update.state !== "PENDING" && update.state !== "PROPOSED");
    if (moved.some((update) => update.state === "APPROVED")) {
      const toolByApproval = new Map(proposals.map((proposal) => [proposal.approvalId, proposal.tool]));
      for (const update of moved) {
        const action = CALENDAR_AI_TOOLS[toolByApproval.get(update.id) ?? ""];
        if (action) dispatchCalendarChange({ action });
      }
    }
    if (moved.some((update) => update.state === "PENDING")) watchingSince.current = Date.now();
    if (moved.length > 0) setApplying((current) => new Set([...current].filter((id) => !moved.some((update) => update.id === id))));
    setLive((current) => {
      const next = { ...current };
      for (const update of updates) next[update.id] = mergeStatus(current[update.id], update);
      return next;
    });
    if (decided) onDecided();
  }, [statuses, onDecided]);

  const poll = useCallback(async (ids: string[]) => {
    if (ids.length === 0) return;
    try {
      applyStatuses(await fetchActionStatuses(ids));
    } catch { /* quiet: the next round tries again */ }
  }, [applyStatuses]);

  // timer: quick for 5 minutes after something started waiting, then slow while the dock is open
  useEffect(() => {
    if (!open || !waitingKey) return;
    const delay = applying.size > 0 || Date.now() - watchingSince.current < FAST_POLL_WINDOW_MS ? FAST_POLL_MS : SLOW_POLL_MS;
    const timer = setTimeout(() => {
      void poll(waitingKey.split(",")).finally(() => setLive((current) => ({ ...current })));
    }, delay);
    return () => clearTimeout(timer);
  }, [open, waitingKey, applying, live, poll]);

  // right away when the window regains focus
  useEffect(() => {
    if (!open || !waitingKey) return;
    const onFocus = () => void poll(waitingKey.split(","));
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [open, waitingKey, poll]);

  const run = useCallback(async (ids: string[], request: () => Promise<{ actions: ActionStatus[]; applying?: boolean }>, fallbackError: string) => {
    if (ids.some((id) => inFlight.current.has(id))) return;
    for (const id of ids) inFlight.current.add(id);
    setRequesting((current) => new Set([...current, ...ids]));
    try {
      const result = await request();
      applyStatuses(result.actions);
      if (result.applying) setApplying((current) => new Set([...current, ...ids]));
    } catch (error) {
      toast.error(errorMessage(error, fallbackError));
      // the card may have moved on meanwhile (expired, withdrawn, decided elsewhere): show where it stands
      void poll(ids);
    } finally {
      for (const id of ids) inFlight.current.delete(id);
      setRequesting((current) => new Set([...current].filter((id) => !ids.includes(id))));
    }
  }, [applyStatuses, poll]);

  const decide = useCallback(
    (id: string, decision: ActionDecision, fallbackError: string, note?: string) =>
      run([id], async () => {
        const result = await decideAction(id, decision, note);
        return { actions: [result.action], applying: result.applying };
      }, fallbackError),
    [run],
  );
  const decideMany = useCallback(
    (ids: string[], decision: ActionDecision, fallbackError: string) => run(ids, async () => ({ actions: await decideActions(ids, decision) }), fallbackError),
    [run],
  );

  return { statuses, busy, decide, decideMany, hasPending: pendingIds.length > 0 };
}