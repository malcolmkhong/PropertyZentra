"use client";

/**
 * The actions of listing-cards. Toolbar: sort and "Show n more" re-run the read tool without the AI
 * (free; the block's cards are replaced), "Compare these" asks the assistant (a normal message).
 * Per card: a member fills in a viewing request / an enquiry right on the card (`propose`
 * viewing_request_create / enquiry_create), agents and admins open the listing page in a new tab
 * (their portal stays open); the listing's agent prepares a new asking price (`propose`
 * property_update). Each prepared change → the usual confirmation card, and the card shows that
 * card's live status (ProposalNote).
 */
import { useState } from "react";
import { CalendarPlus, ExternalLink, GitCompareArrows, MessageSquare, PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fillText } from "@/lib/chat/chat-i18n";
import { genuiStrings } from "@/lib/genui/i18n";
import type { BlockViewProps } from "@/lib/genui/types";
import { cn } from "@/lib/core/utils";
import type { FormToolName } from "../action-form/fields";
import { ToolForm } from "../action-form/form";
import { outcomeErrorText } from "../action-form/outcome";
import { ProposalNote, proposalClosed, useProposalState } from "../../proposal-note";
import { AGENT_SORTS, LISTING_CARDS_TEXT, MAX_ITEMS, MORE_STEP, SEARCH_SORTS, shortListingTitle, type ListingCardItem, type ListingCardsProps, type ListingCardsState } from "./spec";

type ActionProps = Pick<BlockViewProps<ListingCardsProps, ListingCardsState>, "lang" | "role" | "readOnly" | "onAction" | "state">;

const SMALL_BUTTON = "h-7 gap-1 px-2 text-[11px] font-medium text-bronze-dark hover:text-bronze-dark max-sm:h-11";

/** The rerun actions of each variant (spec.actions keys); saved listings have no sort. */
const RERUN: Record<ListingCardsProps["variant"], { more: string; sort?: string }> = {
  search: { more: "more", sort: "sort" },
  saved: { more: "moreSaved" },
  agent: { more: "moreMine", sort: "sortMine" },
};

/**
 * "Compare these": the listings' short names for the message (the full title where two short names
 * would read the same) and their slugs for the platform note.
 */
export function comparePayload(items: readonly ListingCardItem[]): { slugs: string[]; names: string[] } {
  const short = items.map((item) => shortListingTitle(item.title));
  const names = short.map((name, index) => (short.indexOf(name) !== short.lastIndexOf(name) ? items[index].title : name));
  return { slugs: items.map((item) => item.slug), names };
}

export function ListingToolbar({ props, lang, readOnly, onAction }: ActionProps & { props: ListingCardsProps }) {
  const text = LISTING_CARDS_TEXT[lang];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (readOnly) return null;
  const rerun = RERUN[props.variant];
  const shown = props.items.length;
  const moreCount = Math.min(MORE_STEP, MAX_ITEMS - shown, (props.total ?? shown) - shown);
  const sorts = props.variant === "agent" ? AGENT_SORTS : SEARCH_SORTS;
  const run = async (action: string, payload: Record<string, unknown>) => {
    setBusy(true);
    try {
      setError(outcomeErrorText(await onAction(action, payload), lang));
    } finally {
      setBusy(false);
    }
  };
  const canCompare = props.variant !== "agent" && shown >= 2;
  if (!rerun.sort && moreCount <= 0 && !canCompare) return null;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        {rerun.sort && (
          <label className="inline-flex items-center gap-1 text-muted-foreground">
            {text.sortBy}
            <select
              value={props.sort ?? "NEWEST"}
              disabled={busy}
              onChange={(event) => void run(rerun.sort!, { sort: event.target.value })}
              className="h-7 rounded-md border bg-transparent px-1.5 text-[11px] text-foreground max-sm:h-11"
            >
              {sorts.map((sort) => <option key={sort} value={sort}>{text.sorts[sort]}</option>)}
            </select>
          </label>
        )}
        {moreCount > 0 && (
          <Button type="button" variant="ghost" size="sm" disabled={busy} aria-busy={busy} className={SMALL_BUTTON} onClick={() => void run(rerun.more, { limit: shown + moreCount })}>
            {fillText(text.more, { n: moreCount })}
          </Button>
        )}
        {canCompare && (
          <Button type="button" variant="ghost" size="sm" disabled={busy} className={SMALL_BUTTON} onClick={() => void run("compare", comparePayload(props.items.slice(0, 5)))}>
            <GitCompareArrows className="size-3.5" aria-hidden />{text.compare}
          </Button>
        )}
      </div>
      {error && <p role="alert" className="text-[11px] text-destructive">{error}</p>}
    </div>
  );
}

/** The member forms of a card: spec action → the action-form tool whose fields it shows. */
const MEMBER_FORMS = { bookViewing: "viewing_request_create", enquire: "enquiry_create" } as const satisfies Record<string, FormToolName>;
type MemberForm = keyof typeof MEMBER_FORMS;

/**
 * Under one card: a member's "Book a viewing" / "Enquire" (the action-form fields of
 * viewing_request_create / enquiry_create, inline), an agent's or admin's links to the listing page,
 * or — on the agent's own listings — "Edit price…".
 */
export function CardActions({ item, variant, lang, role, readOnly, state, onAction }: ActionProps & { item: ListingCardItem; variant: ListingCardsProps["variant"] }) {
  const text = LISTING_CARDS_TEXT[lang];
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<MemberForm | null>(null);
  const [price, setPrice] = useState(item.priceValue !== undefined ? String(item.priceValue) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preparedId = state?.proposed?.[item.slug];
  const prepared = useProposalState(preparedId);
  if (readOnly) return null;
  // the card's live status; a cancelled / expired card offers the actions again
  if (preparedId && !proposalClosed(prepared)) return <ProposalNote approvalId={preparedId} lang={lang} className="px-1" />;

  /** Runs a propose action; on success the card remembers the approval (it then says "sent for review"). */
  const propose = async (action: MemberForm | "editPrice", args: Record<string, unknown>) => {
    const outcome = await onAction(action, args);
    if (outcome.ok && outcome.action) await onAction("proposed", { proposed: { ...(state?.proposed ?? {}), [item.slug]: outcome.action.approvalId } });
    return outcome;
  };

  if (variant !== "agent") {
    // agents and admins do not book viewings or enquire for themselves: the listing opens in a new tab, their portal stays
    if (role !== "USER") {
      return (
        <a href={`/property/${item.slug}`} target="_blank" rel="noopener noreferrer" className={cn(SMALL_BUTTON, "inline-flex w-fit items-center rounded-md px-2 hover:bg-muted")}>
          <ExternalLink className="size-3.5" aria-hidden />{text.openListing}
        </a>
      );
    }
    const label: Record<MemberForm, string> = { bookViewing: text.book, enquire: text.enquire };
    const press = (action: MemberForm) => setForm((current) => (current === action ? null : action));
    return (
      <div className="flex flex-col gap-1 px-0.5">
        <div className="flex flex-wrap gap-1">
          <Button type="button" variant="ghost" size="sm" aria-expanded={form === "bookViewing"} className={SMALL_BUTTON} onClick={() => press("bookViewing")}>
            <CalendarPlus className="size-3.5" aria-hidden />{label.bookViewing}
          </Button>
          <Button type="button" variant="ghost" size="sm" aria-expanded={form === "enquire"} className={SMALL_BUTTON} onClick={() => press("enquire")}>
            <MessageSquare className="size-3.5" aria-hidden />{label.enquire}
          </Button>
        </div>
        {form && (
          <ToolForm
            key={form}
            tool={MEMBER_FORMS[form]}
            initial={{ listing: item.id ?? item.slug }}
            lang={lang}
            title={label[form]}
            compact
            onSubmit={(args) => propose(form, args)}
            onCancel={() => setForm(null)}
            cancelLabel={text.cancel}
          />
        )}
      </div>
    );
  }

  if (role !== "AGENT" || !item.id) return null;
  const submit = async () => {
    const value = Number(price.replace(/[,\s]/g, ""));
    setBusy(true);
    setError(null);
    try {
      setError(outcomeErrorText(await propose("editPrice", { id: item.id, price: value }), lang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-1 px-0.5">
      {editing ? (
        <div className="flex flex-wrap items-center gap-1">
          <label htmlFor={`price-${item.slug}`} className="sr-only">{text.newPrice}</label>
          <Input id={`price-${item.slug}`} inputMode="decimal" value={price} disabled={busy} onChange={(event) => setPrice(event.target.value)} placeholder={text.newPrice} className="h-8 w-32 text-xs max-sm:h-11" />
          <Button type="button" size="sm" disabled={busy || !(Number(price.replace(/[,\s]/g, "")) > 0)} className={cn(SMALL_BUTTON, "bg-bronze text-white hover:bg-bronze-dark hover:text-white")} onClick={() => void submit()}>
            {genuiStrings(lang).reviewChange}
          </Button>
          <Button type="button" variant="ghost" size="sm" disabled={busy} className={SMALL_BUTTON} onClick={() => setEditing(false)}>{text.cancel}</Button>
        </div>
      ) : (
        <Button type="button" variant="ghost" size="sm" className={cn(SMALL_BUTTON, "w-fit")} onClick={() => setEditing(true)}>
          <PenLine className="size-3.5" aria-hidden />{text.editPrice}
        </Button>
      )}
      {error && <p role="alert" className="text-[11px] text-destructive">{error}</p>}
    </div>
  );
}
