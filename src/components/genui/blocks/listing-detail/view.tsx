"use client";

/**
 * listing-detail view: the site's PropertyCard (non-compact: save ❤ and compare ⇄ as on /properties),
 * the listing's other photos, its key facts and facilities. Narrow container: stacked; regular and
 * wide: card left, facts right. Members get "Book a viewing…" (a chat message to the assistant).
 */
import { useState } from "react";
import Link from "next/link";
import { CalendarPlus } from "lucide-react";
import { PropertyCard, PropertyCardSkeleton, type PropertyCardData } from "@/components/property/property-card";
import { fillText } from "@/lib/chat/chat-i18n";
import { formatRM, formatSqft, labelize, STATUS_LABELS } from "@/lib/core/format";
import type { BlockViewProps } from "@/lib/genui/types";
import { cn } from "@/lib/core/utils";
import { LISTING_DETAIL_TEXT, type ListingDetail, type ListingDetailProps } from "./spec";

/** Photos after the cover shown in the strip (Expand shows every photo). */
const STRIP_PHOTOS = 4;
/** Facility chips before "+n more" (Expand shows all). */
const FIRST_FACILITIES = 8;

type Text = (typeof LISTING_DETAIL_TEXT)["en"];

function cardData(item: ListingDetail): PropertyCardData {
  return {
    id: item.id,
    slug: item.slug,
    title: item.title,
    price: item.priceValue,
    originalPrice: item.originalPrice ?? null,
    psf: item.psf ?? null,
    listingType: item.listingType,
    propertyType: item.propertyTypeCode,
    tenure: item.tenureCode,
    bedrooms: item.bedrooms,
    bathrooms: item.bathrooms,
    carParks: item.carParks,
    builtUp: item.builtUp ?? 0,
    address: item.address ?? item.city,
    images: JSON.stringify(item.images),
    featured: item.featured,
    verification: item.verification,
    status: item.status,
    areaName: item.areaName ?? null,
    projectName: item.projectName ?? null,
  };
}

function place(name: string | null | undefined, href: string | null): React.ReactNode {
  if (!name) return null;
  return href ? <Link href={href} className="font-medium text-bronze-dark hover:underline">{name}</Link> : name;
}

/** Label → value rows; facts the listing does not have are left out. */
function keyFacts(item: ListingDetail, text: Text): [string, React.ReactNode][] {
  const facts: [string, React.ReactNode][] = [
    [text.psf, item.psf ? `${formatRM(item.psf)}/sqft` : null],
    [text.builtUp, item.builtUp ? formatSqft(item.builtUp) : null],
    [text.landArea, item.landArea ? formatSqft(item.landArea) : null],
    [text.floor, item.floor ? (item.totalFloors ? fillText(text.floorOf, { floor: item.floor, total: item.totalFloors }) : String(item.floor)) : null],
    [text.tenure, item.tenure],
    [text.furnishing, item.furnish ? labelize(item.furnish) : null],
    [text.condition, item.condition ? labelize(item.condition) : null],
    [text.occupancy, item.occupancy ? labelize(item.occupancy) : null],
    [text.maintenance, item.maintenanceFee ? fillText(text.perMonth, { amount: formatRM(item.maintenanceFee) }) : null],
    [text.area, place(item.areaName, item.areaSlug ? `/areas/${item.areaSlug}` : null)],
    [text.project, place(item.projectName, item.projectSlug ? `/projects/${item.projectSlug}` : null)],
    [text.agent, item.agent ?? null],
    [text.status, item.status && item.status !== "ACTIVE" ? STATUS_LABELS[item.status] ?? labelize(item.status) : null],
    [text.posted, item.posted ?? null],
  ];
  return facts.filter(([, value]) => value !== null && value !== "");
}

function Photos({ item, text, expanded }: { item: ListingDetail; text: Text; expanded: boolean }) {
  const others = item.images.slice(1, expanded ? undefined : 1 + STRIP_PHOTOS);
  if (others.length === 0) return null;
  return (
    <div aria-label={fillText(text.photos, { title: item.title })} className={cn("flex gap-2", expanded ? "flex-wrap" : "snap-x overflow-x-auto pb-1")}>
      {others.map((url, index) => (
        <a key={`${url}-${index}`} href={url} target="_blank" rel="noopener noreferrer" className="shrink-0 snap-start rounded-md focus-visible:outline-2 focus-visible:outline-bronze">
          <img src={url} alt={item.title} loading="lazy" className={cn("rounded-md border object-cover", expanded ? "h-32 w-48" : "h-16 w-24")} />
        </a>
      ))}
    </div>
  );
}

function Facilities({ names, text, expanded }: { names: string[]; text: Text; expanded: boolean }) {
  const [all, setAll] = useState(false);
  if (names.length === 0) return null;
  const shown = expanded || all ? names : names.slice(0, FIRST_FACILITIES);
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{text.facilities}</p>
      <ul className="flex flex-wrap gap-1.5">
        {shown.map((name) => (
          <li key={name} className="rounded-full border bg-background px-2.5 py-1 text-xs text-foreground/90">{name}</li>
        ))}
        {shown.length < names.length && (
          <li>
            <button type="button" onClick={() => setAll(true)} className="h-7 rounded-full px-2 text-xs font-medium text-bronze-dark hover:bg-muted max-sm:h-11">
              {fillText(text.moreFacilities, { n: names.length - shown.length })}
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}

export function View({ props, lang, role, expanded, readOnly, onAction }: BlockViewProps<ListingDetailProps>) {
  const text = LISTING_DETAIL_TEXT[lang];
  const { item } = props;
  const facts = keyFacts(item, text);
  const canBook = role === "USER" && !readOnly && (item.status ?? "ACTIVE") === "ACTIVE";

  return (
    <section aria-label={props.title ?? item.title} className={cn("@container flex w-full min-w-0 flex-col gap-3", !props.title && "max-sm:pt-10")}>
      {props.title && <p className="pr-9 text-xs font-medium max-sm:pr-12">{props.title}</p>}
      <div className="flex flex-col gap-3 @[420px]:flex-row @[420px]:items-start">
        <div className="flex w-full flex-col gap-2 @[420px]:w-[min(50%,320px)] @[420px]:shrink-0">
          <PropertyCard property={cardData(item)} />
          <Photos item={item} text={text} expanded={expanded} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <dl aria-label={text.facts} className={cn("grid grid-cols-2 gap-x-3 gap-y-2 text-xs", expanded && "@[600px]:grid-cols-3")}>
            {facts.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-[11px] text-muted-foreground">{label}</dt>
                <dd className="break-words text-foreground">{value}</dd>
              </div>
            ))}
          </dl>
          <Facilities names={item.facilities ?? []} text={text} expanded={expanded} />
          <div className="flex flex-wrap gap-2">
            <Link href={`/property/${item.slug}`} className="inline-flex h-8 items-center rounded-md border px-3 text-xs font-medium hover:bg-muted max-sm:h-11">
              {text.open}
            </Link>
            {canBook && (
              <button
                type="button"
                onClick={() => void onAction("bookViewing", { title: item.title, slug: item.slug })}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-bronze px-3 text-xs font-medium text-white hover:bg-bronze-dark max-sm:h-11"
              >
                <CalendarPlus className="size-3.5" aria-hidden />
                {text.bookViewing}
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/** One listing: the card's shape and a block of fact lines (BlockSkeletonProps unused: always one listing). */
export function Skeleton() {
  return (
    <div aria-busy className="@container flex w-full min-w-0 flex-col gap-3 @[420px]:flex-row">
      <div className="w-full @[420px]:w-[min(50%,320px)] @[420px]:shrink-0">
        <PropertyCardSkeleton />
      </div>
      <div className="grid flex-1 grid-cols-2 content-start gap-3">
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className="h-7 animate-pulse rounded bg-muted" />
        ))}
      </div>
    </div>
  );
}
