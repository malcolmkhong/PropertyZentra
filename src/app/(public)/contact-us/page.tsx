import type { Metadata } from "next";
import {
  Clock3,
  Landmark,
  Mail,
  MapPin,
  Phone,
  Timer,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Section } from "@/components/layout/section";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { ContactForm } from "./_components/contact-form";
import { ContactMap } from "./_components/contact-map";
import { searchParamValue, type PageSearchParams } from "@/components/public/search-params";

export const metadata: Metadata = {
  title: "Contact Us",
  description:
    "Reach the PropertyZentra team for listing questions, buying or selling guidance, data corrections and partnerships. We respond within one business day.",
  alternates: { canonical: "/contact-us" },
};

const CONTACT_ROWS = [
  {
    icon: Mail,
    label: "Email",
    value: "hello@propertyzentra.my",
    href: "mailto:hello@propertyzentra.my",
  },
  {
    icon: Phone,
    label: "Phone",
    value: "+603-2711 8888",
    href: "tel:+60327118888",
  },
  {
    icon: MapPin,
    label: "Office",
    value: "Level 20, Menara Ativo, No. 1, Jalan Kia Peng, 50450 Kuala Lumpur",
  },
  {
    icon: Clock3,
    label: "Office hours",
    value: "Monday to Friday, 9:00am to 6:00pm (MYT)",
  },
];

const FAQS = [
  {
    q: "Is PropertyZentra a property agency?",
    a: "No — PropertyZentra is a research platform, not an agency. We do not represent buyers or sellers in transactions and we do not take commission. Our role is to give you transacted-price context, verified listings and honest market information so you can make better decisions — with or without an agent.",
  },
  {
    q: "Where does the market data come from?",
    a: "Market figures are seeded from sample records for demonstration, and our research pipeline is configured to pull from NAPIC/JPPH and other permitted government sources through our data pipeline. Every figure shows its source and verification date — sample data is always labelled as such.",
  },
  {
    q: "Are the bank rates shown official?",
    a: "Loan rates on PropertyZentra are indicative only. They are compiled from bank publications and monitored by our banking workflow, but final pricing always depends on your credit profile and the bank's offer. Verify directly with the bank before making financing decisions.",
  },
  {
    q: "How do I list a property on PropertyZentra?",
    a: "Contact the team through this page (choose Selling & listing as the topic) and we will guide you through listing requirements, verification and photos. Listings go through a verification step before they appear on the marketplace.",
  },
  {
    q: "Is my data private?",
    a: "Yes — we are PDPA-conscious and collect only the minimum this form asks for: your name, email, optional phone number and your message. We do not sell data, and enquiry details are used solely to respond to you.",
  },
  {
    q: "How often is the data updated?",
    a: "Scheduled workflows refresh different datasets on different cycles — news research runs on short intervals, banking rates are checked daily, and market statistics follow official release calendars. Every record carries an updated or verified timestamp so you can judge freshness yourself.",
  },
];



export default async function ContactPage({ searchParams }: { searchParams: Promise<PageSearchParams> }) {
  const params = await searchParams;
  const agentName = searchParamValue(params, "agent").trim() || undefined;
  const agentId = searchParamValue(params, "agentId").trim() || undefined;

  return (
    <>
      <PageHeader
        title="Contact Us"
        description="Listing questions, buying or selling guidance, data corrections, partnerships — the team reads every message."
        crumbs={[{ label: "Contact Us" }]}
      />

      <div className="mx-auto max-w-7xl px-4 py-8 lg:px-8 lg:py-10">
        <div className="grid gap-6 lg:grid-cols-5">
          {/* Info card */}
          <div className="space-y-4 lg:col-span-2">
            <div className="rounded-lg border bg-card p-5 shadow-sm sm:p-6">
              <h2 className="font-serif text-base font-semibold text-foreground">PropertyZentra HQ</h2>
              <dl className="mt-4 space-y-4">
                {CONTACT_ROWS.map((row) => (
                  <div key={row.label} className="flex items-start gap-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-bronze-50">
                      <row.icon className="h-5 w-5 text-bronze-dark" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        {row.label}
                      </dt>
                      <dd className="mt-0.5 text-sm leading-relaxed text-foreground">
                        {row.href ? (
                          <a
                            href={row.href}
                            className="font-medium underline-offset-2 hover:text-bronze-dark hover:underline"
                          >
                            {row.value}
                          </a>
                        ) : (
                          row.value
                        )}
                      </dd>
                    </div>
                  </div>
                ))}
              </dl>
              <div className="mt-5 flex items-start gap-3 rounded-lg bg-bronze-50 p-3.5">
                <Timer className="mt-0.5 h-4 w-4 shrink-0 text-bronze-dark" aria-hidden="true" />
                <p className="text-sm leading-relaxed text-bronze-dark">
                  We aim to respond within one business day. Data corrections are prioritised and verified publicly.
                </p>
              </div>
            </div>

            <div className="rounded-lg border bg-card p-5 shadow-sm sm:p-6">
              <h2 className="flex items-center gap-2 font-serif text-base font-semibold text-foreground">
                <Landmark className="h-4 w-4 text-bronze" aria-hidden="true" />
                Not an agency
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                PropertyZentra is a research platform — we do not broker transactions or take commission. For listing or
                guidance requests, use the form and pick the matching topic so your message reaches the right desk.
              </p>
            </div>
          </div>

          {/* Form */}
          <div className="lg:col-span-3">
            <div className="rounded-lg border bg-card p-5 shadow-sm sm:p-6">
              <h2 className="font-serif text-base font-semibold text-foreground">Send us a message</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Fields marked with <span className="text-destructive">*</span> are required.
              </p>
              <div className="mt-5">
                <ContactForm agentName={agentName} agentId={agentId} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* FAQ */}
      <Section
        title="Frequently asked questions"
        description="Quick answers about what PropertyZentra is, where our data comes from and how we handle your information."
        className="pt-2"
        contentClassName="max-w-4xl"
      >
        <Accordion type="single" collapsible className="rounded-lg border bg-card px-5 shadow-sm">
          {FAQS.map((faq, i) => (
            <AccordionItem key={faq.q} value={`faq-${i}`}>
              <AccordionTrigger className="text-sm sm:text-[15px]">{faq.q}</AccordionTrigger>
              <AccordionContent className="text-sm leading-relaxed text-muted-foreground">
                {faq.a}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </Section>

      {/* Map */}
      <Section
        title="Find us"
        description="Level 20, Menara Ativo, No. 1, Jalan Kia Peng, 50450 Kuala Lumpur."
        className="pb-14"
      >
        <ContactMap />
      </Section>
    </>
  );
}
