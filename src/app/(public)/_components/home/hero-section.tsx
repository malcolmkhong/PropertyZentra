/** Homepage hero: background image, agent cutout, headline, search bar, quick links and headline stats. */
import Link from "next/link";
import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { HeroSearchBar } from "../hero-search";
import type { HeroAreaOption } from "../hero-search";
import { QUICK_LINKS } from "./home-types";
import type { HeroStat } from "./home-types";

/** Reserve the hero's height while hero data streams in, avoiding layout shift. */
export function HeroSectionFallback() {
  return (
    <section className="min-h-[520px] bg-charcoal" aria-hidden="true">
      <div className="mx-auto flex min-h-[520px] w-full max-w-7xl items-center px-4 py-14 lg:px-8">
        <div className="w-full max-w-2xl space-y-4">
          <div className="h-3 w-56 animate-pulse rounded bg-white/15" />
          <div className="h-10 w-full animate-pulse rounded bg-white/15" />
          <div className="h-4 w-3/4 animate-pulse rounded bg-white/10" />
          <div className="h-12 w-full animate-pulse rounded-lg bg-white/10" />
        </div>
      </div>
    </section>
  );
}

export function HeroSection({
  heroUrl,
  searchAreas,
  heroStats,
}: {
  heroUrl: string;
  searchAreas: HeroAreaOption[];
  heroStats: HeroStat[];
}) {
  return (
    <section className="relative isolate overflow-hidden bg-charcoal">
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        {heroUrl ? (
          <Image
            src={heroUrl}
            alt="Modern Kuala Lumpur residential towers at dusk"
            fill
            priority
            sizes="100vw"
            className="object-cover"
          />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-r from-charcoal/95 via-charcoal/75 to-charcoal/30" />
      </div>
      {/* Agent cutout — sits just above the hero image layer (z-0 vs -z-10 background),
          below the text content. Decorative, hidden below lg so content keeps full width. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 z-0 hidden w-[34%] max-w-[520px] select-none lg:block [mask-image:linear-gradient(to_right,transparent,black_14%)]"
      >
        <Image
          src="/uploads/hero-agent-cutout.webp"
          alt=""
          fill
          priority
          sizes="(min-width: 1024px) 34vw, 0vw"
          className="object-contain object-bottom"
        />
      </div>
      <div className="mx-auto flex min-h-[520px] w-full max-w-7xl flex-col justify-center px-4 py-14 lg:px-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-bronze-light sm:text-xs">
          Malaysian subsale property intelligence
        </p>
        <h1 className="mt-3 max-w-2xl text-3xl font-semibold leading-tight text-white sm:text-4xl lg:text-[44px] lg:leading-[1.15]">
          Buy subsale property with evidence, not guesswork.
        </h1>
        <p className="mt-4 max-w-xl text-sm leading-relaxed text-white/80 sm:text-base">
          Verified resale listings, area-level price trends, loan comparison and investment math — everything
          you need in one place.
        </p>

        <div className="mt-7 max-w-3xl">
          <HeroSearchBar areas={searchAreas} />
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {QUICK_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-medium text-white backdrop-blur transition-colors hover:bg-white/20"
            >
              {link.label}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ))}
        </div>

        <div className="mt-8 grid max-w-2xl grid-cols-1 gap-3 sm:grid-cols-3">
          {heroStats.map((stat) => (
            <div
              key={stat.label}
              className="rounded-lg border border-white/15 bg-white/10 px-4 py-3 backdrop-blur-sm"
            >
              <p className="font-serif text-xl font-semibold text-white">
                {stat.value.toLocaleString("en-MY")}
              </p>
              <p className="mt-0.5 text-xs text-white/70">{stat.label}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
