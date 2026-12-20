"use client";

/**
 * action-form view: the fields of the tool (fields.ts, drawn by form.tsx), prefilled by the model,
 * editable by the user. "Review change" sends them through the gate (`propose`): the confirmation
 * card appears in the reply and the form turns into a one-line "sent for review". Gate refusals
 * (preflight: unknown listing, wrong value …) show under the button. Nothing is saved by the form itself.
 */
import type { BlockSkeletonProps, BlockViewProps } from "@/lib/genui/types";
import { ProposalNote, proposalClosed, useProposalState } from "../../proposal-note";
import { formTool } from "./fields";
import { ToolForm } from "./form";
import { ACTION_FORM_TEXT, type ActionFormProps, type ActionFormState } from "./spec";

export function View({ props, state, lang, readOnly, onAction }: BlockViewProps<ActionFormProps, ActionFormState>) {
  const text = ACTION_FORM_TEXT[lang];
  const prepared = useProposalState(state?.submitted);
  if (!formTool(props.tool)) return null;
  const title = props.title ?? text.titles[props.tool];

  // the card's live status; a cancelled / expired card brings the form back
  if (state?.submitted && !proposalClosed(prepared)) {
    return <ProposalNote approvalId={state.submitted} lang={lang} label={title} className="rounded-lg border border-dashed px-3 py-2 pr-9 text-xs max-sm:pr-12" />;
  }

  // on success the server saves { submitted: approvalId } in the block state: the form turns into the card's status line
  return (
    <div className="pr-9 max-sm:pr-12">
      <ToolForm tool={props.tool} initial={props.values} lang={lang} readOnly={readOnly} title={title} onSubmit={(args) => onAction(props.tool, args)} />
    </div>
  );
}

export function Skeleton(_: BlockSkeletonProps<ActionFormProps>) {
  return (
    <div aria-busy className="flex w-full flex-col gap-3 rounded-lg border p-3">
      <div className="h-4 w-40 animate-pulse rounded bg-muted" />
      <div className="h-9 w-full animate-pulse rounded bg-muted" />
      <div className="h-9 w-full animate-pulse rounded bg-muted" />
      <div className="h-8 w-28 animate-pulse rounded bg-muted" />
    </div>
  );
}
