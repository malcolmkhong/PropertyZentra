"use client";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

export type FinancingGuide = {
  title: string;
  paragraphs: string[];
};

/** Accordion of financing guides — content is built server-side with live BNM numbers. */
export default function FinancingGuides({ guides }: { guides: FinancingGuide[] }) {
  return (
    <Accordion type="single" collapsible className="rounded-lg border bg-card px-4 shadow-sm sm:px-6">
      {guides.map((g, i) => (
        <AccordionItem key={g.title} value={`guide-${i}`}>
          <AccordionTrigger className="text-left text-sm font-medium sm:text-base">
            {g.title}
          </AccordionTrigger>
          <AccordionContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
            {g.paragraphs.map((p, j) => (
              <p key={j}>{p}</p>
            ))}
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}
