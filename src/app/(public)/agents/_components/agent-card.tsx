import Link from "next/link";
import Image from "next/image";
import { BadgeCheck, Building2, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatRM, formatDate } from "@/lib/core/format";
import { cn } from "@/lib/core/utils";
import type { AgentProfile } from "./agent-data";

function initials(name: string): string {
  return name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export function AgentCard({ agent, className }: { agent: AgentProfile; className?: string }) {
  const photo = agent.avatar ?? agent.verifiedPhoto;

  return (
    <article
      className={cn(
        "group flex flex-col overflow-hidden rounded-xl border bg-card transition-all duration-200 hover:-translate-y-0.5 hover:border-bronze/40 hover:shadow-md",
        className
      )}
    >
      <div className="p-5 pb-4">
        <div className="flex items-start gap-3.5">
          {photo ? (
            <Image
              src={photo}
              alt={`Portrait of ${agent.name}`}
              width={56}
              height={56}
              className="size-14 shrink-0 rounded-full border border-bronze/25 object-cover"
            />
          ) : (
            <div
              className="flex size-14 shrink-0 items-center justify-center rounded-full bg-charcoal text-sm font-semibold text-white"
              aria-hidden="true"
            >
              {initials(agent.name)}
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h3 className="truncate text-base font-semibold text-foreground">{agent.name}</h3>
              {agent.verified && (
                <Badge
                  variant="outline"
                  className="gap-1 border-bronze/40 bg-bronze-50 px-1.5 py-0 text-[10px] font-semibold uppercase tracking-wide text-bronze-dark"
                >
                  <BadgeCheck className="size-3" aria-hidden="true" />
                  LPEPH checked
                </Badge>
              )}
            </div>
            <p className="mt-1 flex items-center gap-1.5 truncate text-[13px] text-muted-foreground">
              <Building2 className="size-3.5 shrink-0 text-bronze" aria-hidden="true" />
              {agent.agency ?? "Independent agent"}
            </p>
            {agent.license && (
              <p className="mt-0.5 font-mono text-[11px] tracking-wide text-muted-foreground/80">
                {agent.license}
              </p>
            )}
            {agent.verified && (
              <p className="mt-1 text-[10px] text-muted-foreground">
                Registration checked against LPEPH public register{agent.verifiedAt ? ` — ${formatDate(agent.verifiedAt)}` : ""}
              </p>
            )}
          </div>
        </div>

        {agent.bio && <p className="mt-3 line-clamp-2 text-[13px] leading-relaxed text-muted-foreground">{agent.bio}</p>}

        <div className="mt-3 flex flex-wrap gap-1.5">
          {agent.specialties.map((specialty) => (
            <span
              key={specialty}
              className="rounded-full border border-bronze/30 bg-bronze-50/60 px-2.5 py-0.5 text-[11px] font-medium text-bronze-dark"
            >
              {specialty}
            </span>
          ))}
        </div>

        {agent.states.length > 0 && (
          <p className="mt-2.5 flex items-center gap-1.5 text-[12px] text-muted-foreground">
            <MapPin className="size-3.5 shrink-0 text-bronze" aria-hidden="true" />
            <span className="truncate">{agent.states.join(" · ")}</span>
          </p>
        )}
      </div>

      {/* listing stats strip */}
      <div className="grid grid-cols-3 divide-x border-y bg-bronze-50/40 text-center">
        <div className="px-2 py-2.5">
          <p className="text-sm font-semibold tabular-nums text-foreground">{agent.forSale}</p>
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">For sale</p>
        </div>
        <div className="px-2 py-2.5">
          <p className="text-sm font-semibold tabular-nums text-foreground">{agent.forRent}</p>
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">For rent</p>
        </div>
        <div className="px-2 py-2.5">
          <p className="text-sm font-semibold tabular-nums text-bronze-dark">{agent.total}</p>
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Total active</p>
        </div>
      </div>

      {/* latest listing collage */}
      {agent.samples.length > 0 && (
        <div className="grid grid-cols-3 gap-1 p-1">
          {agent.samples.map((listing) => (
            <Link
              key={listing.slug}
              href={`/property/${listing.slug}`}
              className="group/l relative block h-20 overflow-hidden rounded-md bg-muted"
              aria-label={`${listing.title} — ${formatRM(listing.price, { compact: true })}`}
            >
              {listing.image ? (
                <Image
                  src={listing.image}
                  alt=""
                  fill
                  sizes="160px"
                  className="object-cover transition-transform duration-300 group-hover/l:scale-105"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-[10px] text-muted-foreground">
                  {listing.listingType === "RENT" ? "For rent" : "For sale"}
                </div>
              )}
              <span className="absolute inset-x-1 bottom-1 truncate rounded bg-charcoal/85 px-1.5 py-0.5 text-[10px] font-medium text-white">
                {formatRM(listing.price, { compact: true })}
              </span>
            </Link>
          ))}
        </div>
      )}

      <div className="mt-auto flex gap-2 border-t p-4">
        <Button
          asChild
          variant="outline"
          size="sm"
          className="h-9 flex-1 border-bronze/40 text-[13px] text-bronze-dark hover:bg-bronze-50 hover:text-bronze-dark"
        >
          <Link href={`/properties?agent=${agent.id}`}>
            View listings{agent.total > 0 ? ` (${agent.total})` : ""}
          </Link>
        </Button>
        <Button asChild size="sm" className="h-9 flex-1 bg-charcoal text-[13px] text-white hover:bg-charcoal-light">
          <Link href={`/contact-us?agentId=${encodeURIComponent(agent.id)}&agent=${encodeURIComponent(agent.name)}`}>Contact agent</Link>
        </Button>
      </div>

      <p className="border-t bg-muted/40 px-4 py-1.5 text-center text-[10px] text-muted-foreground">
        Member since {formatDate(agent.memberSince)}
      </p>
    </article>
  );
}
