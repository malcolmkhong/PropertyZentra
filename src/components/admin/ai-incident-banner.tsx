"use client";

/**
 * The red banner on every admin page while the AI assistant is down (an open AI incident, GET
 * /api/admin/ai-incident): what is wrong, since when, how many users it hit, and where to look —
 * the logs and the AI provider settings. Read on load, every minute and when the window regains
 * focus; it disappears once the next AI reply succeeds (the server closes the incident).
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { formatDateTime, timeAgo } from "@/lib/core/format";

export type AiIncidentCause = "provider_down" | "out_of_credit" | "key_rejected" | "rate_limited" | "budget_reached" | "not_set_up";
export type AiIncident = { id: string; cause: AiIncidentCause; startedAt: string; affectedUsers: number; lastError?: string };

const POLL_MS = 60_000;

/** What the admin reads for each cause (and what to check). */
export const AI_INCIDENT_CAUSE: Record<AiIncidentCause, string> = {
  provider_down: "The AI provider is not responding",
  out_of_credit: "The AI provider account is out of credit",
  key_rejected: "The AI provider rejected the API key",
  rate_limited: "The AI provider is limiting requests",
  budget_reached: "The daily AI budget is used up",
  not_set_up: "No AI provider, key or model is set up",
};

export function AiIncidentBannerView({ incident }: { incident: AiIncident }) {
  const users = `${incident.affectedUsers.toLocaleString("en-MY")} user${incident.affectedUsers === 1 ? "" : "s"} affected`;
  return (
    <div role="alert" className="flex flex-wrap items-start gap-x-3 gap-y-1.5 border-b border-destructive/40 bg-destructive px-4 py-2.5 text-sm text-white">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">AI assistant down — {AI_INCIDENT_CAUSE[incident.cause] ?? incident.cause}</p>
        <p className="text-xs text-white/90">
          Since {formatDateTime(incident.startedAt)} ({timeAgo(incident.startedAt)}) · {users} · users see a short-break message and are not charged.
          {incident.lastError ? ` Last error: ${incident.lastError}` : ""}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2 text-xs font-medium">
        <Link href="/admin/logs" className="rounded-md bg-white/15 px-2.5 py-1.5 hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">View logs</Link>
        <Link href="/admin/settings#settings-ai-provider" className="rounded-md bg-white px-2.5 py-1.5 text-destructive hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">AI settings</Link>
      </div>
    </div>
  );
}

export function AiIncidentBanner() {
  const [incident, setIncident] = useState<AiIncident | null>(null);
  useEffect(() => {
    let isCurrent = true;
    const load = () =>
      fetch("/api/admin/ai-incident", { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => { if (isCurrent && data && typeof data === "object") setIncident("incident" in data ? (data.incident as AiIncident | null | undefined) ?? null : null); })
        .catch(() => {});
    void load();
    const timer = setInterval(load, POLL_MS);
    window.addEventListener("focus", load);
    return () => {
      isCurrent = false;
      clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, []);
  return incident ? <AiIncidentBannerView incident={incident} /> : null;
}
