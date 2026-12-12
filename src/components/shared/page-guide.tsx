"use client";

/**
 * PageGuide — the "How this works" guidance bar required by the AI & Automation
 * UX overhaul (Q4): every tab explains what it is for, where it sits in the
 * pipeline, what its controls do, and what to do next. Collapsible; the open/
 * closed choice is remembered per page in localStorage.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown, CircleHelp, Info } from "lucide-react";

type GuideEntry = {
  /** Question-style heading, e.g. "What does this page do?" */
  q: string;
  /** Plain-language answer. */
  a: string;
};

/** Stage labels of the AI automation pipeline, shown by the PageGuide on sources, copilots, workflows and approvals. */
export const AI_PIPELINE_STEPS = ["Research Sources", "Copilots", "Workflows", "Approval Center", "Published content"];

export function PageGuide({
  storageKey,
  step,
  pipelineSteps,
  intro,
  entries,
  next,
}: {
  storageKey: string;
  /** 1-based position of this page in the automation pipeline. */
  step: number;
  /** Labels for each pipeline stage, shown as a mini map with the current one highlighted. */
  pipelineSteps: string[];
  intro: string;
  entries: GuideEntry[];
  /** Where the user should go next, with an optional link. */
  next: { text: string; href?: string; label?: string };
}) {
  const [open, setOpen] = useState(false);

  // Read the persisted preference asynchronously (after first paint) so SSR and
  // the first client render agree — avoids hydration mismatches. First visit
  // (no stored preference) expands the guide automatically.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const stored = window.localStorage.getItem(`guide:${storageKey}`);
      if (stored === null) setOpen(true);
      else setOpen(stored === "open");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [storageKey]);

  function toggle() {
    const nextOpen = !open;
    setOpen(nextOpen);
    try { window.localStorage.setItem(`guide:${storageKey}`, nextOpen ? "open" : "closed"); } catch { /* private mode */ }
  }

  return (
    <section
      aria-label="How this page works"
      className="overflow-hidden rounded-lg border border-bronze-100 bg-bronze-50/60"
    >
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-3 text-left"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-bronze text-white">
          <CircleHelp className="h-4 w-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-charcoal">
            How this works
            <span className="rounded border border-bronze-200 bg-white px-1.5 py-0.5 text-[11px] font-medium text-bronze-dark">
              Step {step} of {pipelineSteps.length}
            </span>
          </span>
          <span className="mt-0.5 block text-xs text-muted-foreground">{intro}</span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-bronze-dark transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>

      {open && (
        <div className="border-t border-bronze-100 px-4 pb-4 pt-3">
          {/* Pipeline mini-map */}
          <ol className="mb-3 flex flex-wrap items-center gap-1.5 text-[11px]">
            {pipelineSteps.map((label, index) => {
              const stepNumber = index + 1;
              const isCurrent = stepNumber === step;
              return (
                <li key={label} className="flex items-center gap-1.5">
                  <span
                    aria-current={isCurrent ? "step" : undefined}
                    className={`rounded-md border px-2 py-1 font-medium ${
                      isCurrent
                        ? "border-bronze bg-bronze text-white"
                        : "border-bronze-200 bg-white text-muted-foreground"
                    }`}
                  >
                    {stepNumber}. {label}
                  </span>
                  {stepNumber < pipelineSteps.length && <span aria-hidden className="text-bronze-300">→</span>}
                </li>
              );
            })}
          </ol>

          <dl className="grid gap-2.5">
            {entries.map((entry) => (
              <div key={entry.q} className="grid gap-0.5">
                <dt className="flex items-center gap-1.5 text-xs font-semibold text-charcoal">
                  <Info className="h-3 w-3 shrink-0 text-bronze" aria-hidden /> {entry.q}
                </dt>
                <dd className="pl-5 text-xs leading-relaxed text-muted-foreground">{entry.a}</dd>
              </div>
            ))}
          </dl>

          <p className="mt-3 rounded-md border border-bronze-200 bg-white px-3 py-2 text-xs text-charcoal">
            <span className="font-semibold">Next: </span>
            {next.text}{" "}
            {next.href && (
              <Link href={next.href} className="font-semibold text-bronze-dark underline underline-offset-2">
                {next.label ?? "Open"}
              </Link>
            )}
          </p>
        </div>
      )}
    </section>
  );
}
