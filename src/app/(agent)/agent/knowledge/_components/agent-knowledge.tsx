"use client";

import { useMemo, useState } from "react";
import { BookOpen, Search } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useDockStore } from "@/components/chat/dock-store";

const TOPICS = [
  { id: "market", title: "Market Research", summary: "Area demand, asking-price ranges and buyer interest.", articles: ["How to read area demand reports", "Using saved searches to spot demand", "Writing a market update for a client"] },
  { id: "rules", title: "Compliance & Legal", summary: "Advertising rules, consent and fair description guidance.", articles: ["What not to promise in a listing", "Consent for viewing appointments", "Property description checks"] },
  { id: "listings", title: "Listing & Sales", summary: "Listing quality, pricing and enquiry handling.", articles: ["Listing photo checklist", "Setting an honest asking price", "Responding to an enquiry"] },
  { id: "marketing", title: "Marketing & Content", summary: "Drafts, captions and presentation guidance.", articles: ["A simple listing caption structure", "Social post checklist", "Avoiding exaggerated claims"] },
  { id: "service", title: "Customer Service", summary: "Viewing replies, follow-ups and clear communication.", articles: ["Viewing confirmation template", "Following up after a viewing", "Handling difficult questions"] },
  { id: "plans", title: "Plans & Billing", summary: "Your tier, credits and daily limits.", articles: ["Understanding your tier benefits", "Daily AI message limits", "How credit top-ups work"] },
];

export function AgentKnowledge({ initialTopic }: { initialTopic?: string }) {
  const [topic, setTopic] = useState(TOPICS.some((item) => item.id === initialTopic) ? initialTopic! : "market");
  const [query, setQuery] = useState("");
  const setOpen = useDockStore((state) => state.setOpen);
  const current = TOPICS.find((item) => item.id === topic) ?? TOPICS[0];

  const articles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? current.articles.filter((article) => article.toLowerCase().includes(q)) : current.articles;
  }, [current, query]);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><BookOpen className="h-5 w-5" /> Agent Knowledge</CardTitle>
          <CardDescription>Short, practical guides for listing, selling and serving clients. Use AI for a tailored answer.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {TOPICS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => { setTopic(item.id); setQuery(""); }}
                className={`rounded-full border px-3 py-1.5 text-sm ${topic === item.id ? "border-amber-800/30 bg-amber-950/5 font-medium text-amber-900" : "hover:bg-muted"}`}
              >
                {item.title}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{current.title}</CardTitle>
          <CardDescription>{current.summary}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="relative mb-4">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter articles in this topic"
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
            />
          </div>
          <ul className="space-y-2">
            {articles.map((article) => (
              <li key={article} className="rounded-lg border p-4 text-sm">{article}</li>
            ))}
            {articles.length === 0 && <li className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No matching article. Ask AI instead.</li>}
          </ul>
          <div className="mt-5">
            <button type="button" onClick={() => setOpen(true)} className="rounded-md border px-3 py-2 text-sm">
              Ask AI about {String(current.title)}
            </button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
