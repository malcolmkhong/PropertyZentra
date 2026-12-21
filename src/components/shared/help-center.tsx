/**
 * [INPUT]: depends on the dock store for opening chat and setting language, plus shared help UI primitives
 * [OUTPUT]: exports HelpCenter with role-specific help articles and search
 * [POS]: shared member/agent help island; article copy points users to AI memory and assistant features
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
"use client";

import { useMemo, useState } from "react";
import { Bot, ChevronDown, LifeBuoy, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useDockStore } from "@/components/chat/dock-store";

type HelpArticle = { title: string; category: string; summary: string };

const ARTICLES: Record<"member" | "agent", HelpArticle[]> = {
  member: [
    { title: "How saved searches work", category: "Search", summary: "Save your filters and come back to the same results later." },
    { title: "Understanding price alerts", category: "Search", summary: "Get notified when asking prices cross your target." },
    { title: "Requesting a viewing", category: "Viewings", summary: "Choose a time and send a viewing request to the listing agent." },
    { title: "Credits and AI messages", category: "Account", summary: "See what your daily message allowance covers." },
    { title: "AI memory", category: "Account", summary: "Review and manage facts the assistant remembers for you." },
  ],
  agent: [
    { title: "Publishing a listing", category: "Listings", summary: "Create a listing, add photos and submit it for review." },
    { title: "Responding to enquiries", category: "Inquiries", summary: "Keep your replies and viewing offers in one place." },
    { title: "Managing appointments", category: "Calendar", summary: "See confirmed and requested viewings in your calendar." },
    { title: "Tier and listing limits", category: "Account", summary: "Check your current listing and AI message limits." },
    { title: "Writing better listing copy", category: "Marketing", summary: "Use the AI assistant to draft clear, honest descriptions." },
  ],
};

export function HelpCenter({ role }: { role: "member" | "agent" }) {
  const [query, setQuery] = useState("");
  const [openTitle, setOpenTitle] = useState<string | null>(null);
  const setOpen = useDockStore((state) => state.setOpen);
  const setLanguage = useDockStore((state) => state.setLanguage);

  const articles = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ARTICLES[role];
    return ARTICLES[role].filter(
      (article) =>
        article.title.toLowerCase().includes(q) ||
        article.category.toLowerCase().includes(q) ||
        article.summary.toLowerCase().includes(q),
    );
  }, [query, role]);

  function askAi() {
    setLanguage("en");
    setOpen(true);
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><LifeBuoy className="h-5 w-5" /> How can we help?</CardTitle>
          <CardDescription>Search the guides below, or ask your AI assistant directly.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search help articles"
                className="w-full rounded-md border bg-background py-2 pl-9 pr-3 text-sm"
              />
            </div>
            <Button onClick={askAi} className="gap-2"><Bot className="h-4 w-4" /> Ask AI</Button>
          </div>
        </CardContent>
      </Card>

      <div>
        <h2 className="mb-3 text-lg font-semibold">Popular help articles</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {articles.map((article) => (
            <Card key={article.title}>
              <CardHeader>
                <button
                  type="button"
                  onClick={() => setOpenTitle((current) => current === article.title ? null : article.title)}
                  className="flex w-full items-center justify-between gap-3 text-left"
                >
                  <div>
                    <CardTitle className="text-base">{article.title}</CardTitle>
                    <CardDescription className="mt-1">{article.category}</CardDescription>
                  </div>
                  <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${openTitle === article.title ? "rotate-180" : ""}`} />
                </button>
              </CardHeader>
              {openTitle === article.title && (
                <CardContent className="pt-0 text-sm text-muted-foreground">{article.summary}</CardContent>
              )}
            </Card>
          ))}
          {articles.length === 0 && (
            <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">No articles found. Try Ask AI.</p>
          )}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Still need help?</CardTitle>
          <CardDescription>Use the public contact form. We do not provide email support for members or agents.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline"><a href="/contact-us">Open contact form</a></Button>
        </CardContent>
      </Card>
    </div>
  );
}
