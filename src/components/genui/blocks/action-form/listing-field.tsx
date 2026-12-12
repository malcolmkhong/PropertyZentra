"use client";

/**
 * The `listing` field of an action-form (alert on a listing, agent's viewing appointment): a list of
 * the listings this conversation already showed (listing cards, a listing's details, a comparison),
 * sent as their slug, with "Another listing…" for a name or a pasted link (spec.ts turns a
 * /property/<slug> link into the slug; the tool resolves an exact title). No listings in the chat
 * → the text box alone. Never asks for an id or a slug.
 */
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { useDock } from "@/components/chat/dock-context";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import { cn } from "@/lib/core/utils";
import { conversationListings } from "./listing-choices";
import { ACTION_FORM_TEXT } from "./spec";

/** Select value of "Another listing…" (never a slug: slugs have no leading underscore). */
const OTHER = "__other";

type ListingFieldProps = {
  id: string;
  name: string;
  value: string;
  required?: boolean;
  disabled: boolean;
  maxLength?: number;
  lang: ChatLanguage;
  className: string;
  onChange: (value: string) => void;
};

export function ListingField({ id, name, value, required, disabled, maxLength, lang, className, onChange }: ListingFieldProps) {
  const text = ACTION_FORM_TEXT[lang];
  const { blocks } = useDock();
  const listings = conversationListings(blocks);
  const known = listings.some((listing) => listing.slug === value);
  // typed: a name / link, or a prefilled listing that is not among the conversation's cards
  const [typed, setTyped] = useState(() => listings.length === 0 || (value !== "" && !known));
  const common = { id, name, disabled, required, "aria-required": required };

  if (typed) {
    return <Input {...common} type="text" maxLength={maxLength} placeholder={text.listingHint} value={value} onChange={(event) => onChange(event.target.value)} className={className} />;
  }
  return (
    <select
      {...common}
      value={value}
      onChange={(event) => {
        if (event.target.value !== OTHER) return onChange(event.target.value);
        setTyped(true);
        onChange("");
      }}
      className={cn(className, "w-full rounded-md border border-input bg-transparent px-2 shadow-xs focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50")}
    >
      <option value="">{required ? text.choose : text.noListing}</option>
      {listings.map((listing) => <option key={listing.slug} value={listing.slug}>{listing.title}</option>)}
      <option value={OTHER}>{text.otherListing}</option>
    </select>
  );
}
