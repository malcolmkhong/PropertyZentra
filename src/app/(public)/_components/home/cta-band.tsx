/** Homepage closing call-to-action band (compare loans / talk to us) over the secondary hero image. */
import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui/button";

export function CtaBand({ image }: { image?: string }) {
  return (
    <section className="relative isolate overflow-hidden bg-charcoal">
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        {image ? (
          <Image
            src={image}
            alt=""
            fill
            sizes="100vw"
            className="object-cover"
          />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-r from-charcoal/95 via-charcoal/85 to-charcoal/55" />
      </div>
      <div className="mx-auto flex w-full max-w-7xl flex-col items-start gap-6 px-4 py-12 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <div className="max-w-xl">
          <h2 className="text-2xl font-semibold text-white sm:text-3xl">Ready to run the numbers?</h2>
          <p className="mt-2 text-sm leading-relaxed text-white/70">
            Compare indicative home loan packages, model your monthly repayments and see what you can
            comfortably afford before you make an offer.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button asChild size="lg" className="bg-bronze hover:bg-bronze-dark">
            <Link href="/banking">Compare home loans</Link>
          </Button>
          <Button
            asChild
            size="lg"
            variant="outline"
            className="border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white"
          >
            <Link href="/contact-us">Talk to us</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
