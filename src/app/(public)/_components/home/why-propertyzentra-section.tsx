/** Homepage "Why PropertyZentra" feature grid linking to the main product areas. */
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Section } from "@/components/layout/section";
import { FEATURES } from "./home-types";

export function WhyPropertyZentraSection() {
  return (
    <div className="border-y bg-white">
      <Section
        title="Why PropertyZentra"
        description="Listings, location data, financing and investment math — connected in one platform."
        contentClassName="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        {FEATURES.map((feature) => (
          <Link
            key={feature.href}
            href={feature.href}
            className="group flex flex-col rounded-lg border bg-card p-5 shadow-sm transition-shadow hover:shadow-md"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-bronze-50 text-bronze-dark">
              <feature.icon className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="mt-4 text-sm font-semibold transition-colors group-hover:text-bronze-dark">
              {feature.title}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{feature.desc}</p>
            <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-bronze-dark">
              Learn more
              <ArrowRight
                className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </span>
          </Link>
        ))}
      </Section>
    </div>
  );
}
