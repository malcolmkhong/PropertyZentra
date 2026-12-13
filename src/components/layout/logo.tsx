import Link from "next/link";
import { cn } from "@/lib/core/utils";

export function Logo({ className, dark = false }: { className?: string; dark?: boolean }) {
  return (
    <Link href="/" className={cn("flex items-center gap-2.5 shrink-0", className)} aria-label="PropertyZentra home">
      <span className="relative flex h-9 w-9 items-center justify-center rounded-md bg-charcoal">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
          <path d="M3.5 11.5 12 4l8.5 7.5" stroke="#A88B63" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M6 10.8V19a.8.8 0 0 0 .8.8h10.4a.8.8 0 0 0 .8-.8v-8.2" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M10 19.5v-5h4v5" stroke="#A88B63" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className="flex flex-col leading-none">
        <span className={cn("font-serif text-lg font-semibold tracking-tight", dark ? "text-white" : "text-foreground")}>
          Property<span className="text-bronze">Zentra</span>
        </span>
        <span className={cn("mt-0.5 text-[9px] font-medium uppercase tracking-[0.18em]", dark ? "text-white/60" : "text-muted-foreground")}>
          Subsale Intelligence
        </span>
      </span>
    </Link>
  );
}
