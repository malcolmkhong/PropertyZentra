"use client";

/**
 * [INPUT]: uses apiJson from @/lib/core/api-client against /api/account/memory, /sources, /feedback and /[id] routes
 * [OUTPUT]: renders the shared member/agent AI memory screen: scope tabs, preference/generic fact forms, agency proposal flow, confirm/undo/delete actions, badges, recent memory sources and feedback
 * [POS]: shared client island for account/home-search and agent/memory; every write targets a server-returned scope, agent agency writes enter as audited proposals
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { useCallback, useEffect, useState } from "react";
import { Building2, CheckCircle2, Loader2, Pencil, RefreshCw, Sparkles, ThumbsDown, ThumbsUp, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { formatDate } from "@/lib/core/format";
import { displayValue, MemoryScopeTabs, scopeLabel, type Memory, type MemoryScopeOption } from "./memory-scope";

type AgencyContext = { agencyId: string; agencyName: string; sharingEnabled: boolean; canShareMemory: boolean };
type Response = { memories: Memory[]; scopes?: MemoryScopeOption[]; agency?: AgencyContext | null; error?: string };

type SourceItem = {
  id: string;
  key: string;
  value: string;
  category: string;
  namespace: string;
  layer: "core" | "relevant";
  score: number;
  why: string;
};

type SourceEvent = { id: string; createdAt: string; chatSessionId: string | null; sources: SourceItem[] };
type SourcesResponse = { events?: SourceEvent[] };

function displaySourceValue(raw: string): string {
  return displayValue(raw);
}

const PREFERENCE_FIELDS = [
  { key: "home_search.areas", label: "Preferred areas", placeholder: "e.g. Cheras, Mont Kiara, Penang Island" },
  { key: "home_search.budget", label: "Budget", placeholder: "e.g. RM 500,000–750,000" },
  { key: "home_search.property_type", label: "Property type", placeholder: "e.g. condominium, landed, new launch" },
  { key: "home_search.deal_breaker", label: "Deal breaker", placeholder: "e.g. must have 3 bedrooms, near LRT" },
] as const;

const CATEGORIES = ["preference", "fact", "habit", "style", "temporary"] as const;

export function HomeSearchMemoryForm() {
  const [memories, setMemories] = useState<Memory[]>([]);
  const [scopes, setScopes] = useState<MemoryScopeOption[]>([]);
  const [agency, setAgency] = useState<AgencyContext | null>(null);
  const [activeNamespace, setActiveNamespace] = useState("MEMBER_HOME_SEARCH");
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [newKey, setNewKey] = useState("");
  const [newValue, setNewValue] = useState("");
  const [newCategory, setNewCategory] = useState<string>("preference");
  const [sourceEvents, setSourceEvents] = useState<SourceEvent[]>([]);
  const [feedback, setFeedback] = useState<Record<string, string>>({});
  const [correcting, setCorrecting] = useState<string | null>(null);
  const [correction, setCorrection] = useState("");

  const load = useCallback(async () => {
    try {
      const [data, sourceData] = await Promise.all([
        apiJson<Response>("/api/account/memory"),
        apiJson<SourcesResponse>("/api/account/memory/sources").catch(() => ({ events: [] as SourceEvent[] })),
      ]);
      const nextScopes = data.scopes?.length ? data.scopes : [{ namespace: "MEMBER_HOME_SEARCH", scopeType: "MEMBER" }];
      setMemories(data.memories ?? []);
      setScopes(nextScopes);
      setAgency(data.agency ?? null);
      setActiveNamespace((current) => (nextScopes.some((scope) => scope.namespace === current) ? current : nextScopes[0].namespace));
      setSourceEvents(sourceData.events ?? []);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Could not load your memory"));
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const scopedMemories = memories.filter((memory) => memory.namespace === activeNamespace);
  const active = scopedMemories.filter((memory) => memory.status === "active");
  const pending = scopedMemories.filter((memory) => memory.status === "draft");
  const stale = scopedMemories.filter((memory) => memory.status === "expired");
  const activeLabel = scopeLabel(activeNamespace);
  const isHomeScope = activeNamespace === "MEMBER_HOME_SEARCH";
  const isAgencyScope = activeNamespace === "AGENCY_WORK";
  const canWriteAgency = Boolean(agency?.sharingEnabled && agency?.canShareMemory);
  const canProposeAgency = !isAgencyScope || canWriteAgency;

  function fieldValue(key: string): string {
    const row = active.find((memory) => memory.key === key);
    return row ? displayValue(row.value) : "";
  }

  async function run(action: string, task: () => Promise<unknown>) {
    setBusy(action);
    setError(null);
    try {
      await task();
      await load();
    } catch (e) {
      setError(errorMessage(e, "Memory action failed"));
    } finally {
      setBusy(null);
    }
  }

  function savePreference(key: string) {
    const value = (drafts[key] ?? fieldValue(key)).trim();
    void run(key, async () => {
      await apiJson("/api/account/memory", {
        method: "POST",
        body: JSON.stringify({ namespace: "MEMBER_HOME_SEARCH", key, value, category: "preference" }),
      });
      setDrafts((prev) => ({ ...prev, [key]: "" }));
    });
  }

  function saveGeneric() {
    const key = newKey.trim();
    const value = newValue.trim();
    if (!key || !value) {
      setError("Key and value are required.");
      return;
    }
    void run("new-memory", async () => {
      await apiJson("/api/account/memory", {
        method: "POST",
        body: JSON.stringify({ namespace: activeNamespace, key, value, category: newCategory, ...(isAgencyScope ? { draft: true } : {}) }),
      });
      setNewKey("");
      setNewValue("");
      if (isAgencyScope) setNotice("Agency proposal saved. Confirm it to share with the agency.");
    });
  }

  function mutate(id: string, body: Record<string, unknown>, method = "PATCH") {
    void run(id, async () => {
      await apiJson(`/api/account/memory/${id}`, { method, ...(method === "PATCH" ? { body: JSON.stringify(body) } : {}) });
    });
  }

  async function consolidate() {
    setBusy("consolidate");
    setError(null);
    setNotice(null);
    try {
      const data = await apiJson<{ outcomes?: Array<{ action?: string }> }>("/api/account/memory/consolidate", {
        method: "POST",
        body: JSON.stringify({}),
      });
      const changed = (data.outcomes ?? []).filter((outcome) => outcome.action && outcome.action !== "NOOP" && outcome.action !== "REJECTED").length;
      setNotice(changed > 0 ? `Consolidated ${changed} memory update(s).` : "No new memory suggestions.");
      await load();
    } catch (e) {
      setError(errorMessage(e, "Could not consolidate memory"));
    } finally {
      setBusy(null);
    }
  }

  async function giveFeedback(memoryId: string, verdict: "relevant" | "not_relevant") {
    setBusy(`feedback:${memoryId}`);
    setError(null);
    setNotice(null);
    try {
      await apiJson("/api/account/memory/feedback", { method: "POST", body: JSON.stringify({ memoryId, verdict }) });
      setFeedback((prev) => ({ ...prev, [memoryId]: verdict }));
      setNotice("Feedback saved.");
    } catch (e) {
      setError(errorMessage(e, "Could not save memory feedback"));
    } finally {
      setBusy(null);
    }
  }

  async function saveCorrection(memoryId: string) {
    const value = correction.trim();
    if (!value) {
      setError("Correction cannot be empty.");
      return;
    }
    setBusy(`feedback:${memoryId}`);
    setError(null);
    setNotice(null);
    try {
      await apiJson(`/api/account/memory/${memoryId}`, {
        method: "PATCH",
        body: JSON.stringify({ value, reason: "Corrected from memory sources" }),
      });
      await apiJson("/api/account/memory/feedback", { method: "POST", body: JSON.stringify({ memoryId, verdict: "correction" }) });
      setFeedback((prev) => ({ ...prev, [memoryId]: "correction" }));
      setCorrecting(null);
      setCorrection("");
      setNotice("Correction saved.");
      await load();
    } catch (e) {
      setError(errorMessage(e, "Could not correct memory"));
    } finally {
      setBusy(null);
    }
  }

  if (!loaded) {
    return <Card><CardContent className="flex items-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading your memory…</CardContent></Card>;
  }

  return (
    <div className="space-y-6">
      {error && <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      {notice && <p className="rounded-md border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">{notice}</p>}

      <Card>
        <CardHeader>
          <CardTitle>Memory scopes</CardTitle>
          <CardDescription>Choose which memory this account manages. Only scopes available to your role appear here.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <MemoryScopeTabs
            scopes={scopes}
            selected={activeNamespace}
            onSelect={(namespace) => {
              setActiveNamespace(namespace);
              setNewKey("");
              setNewValue("");
            }}
          />
          {agency && !agency.sharingEnabled && (
            <p className="rounded-md border border-muted-foreground/30 bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
              Agency memory sharing is switched off by an admin for {agency.agencyName}.
            </p>
          )}
          {activeNamespace === "AGENCY_WORK" && (
            <div className="space-y-2">
              <p className="rounded-md border border-amber-500/40 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
                Visible to agents in your agency. Changes affect teammates.
              </p>
              {canWriteAgency ? (
                <p className="rounded-md border px-3 py-2 text-sm text-muted-foreground">
                  Proposals wait for confirmation before teammates or assistants can use them.
                </p>
              ) : (
                <p className="rounded-md border px-3 py-2 text-sm text-muted-foreground">
                  Read-only: ask an admin for agency sharing permission to propose changes.
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {isHomeScope ? (
        <Card>
          <CardHeader>
            <CardTitle>Your search preferences</CardTitle>
            <CardDescription>Saved to your account. Your AI assistant uses confirmed facts to give more relevant help.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {PREFERENCE_FIELDS.map((field) => {
              const current = fieldValue(field.key);
              const value = drafts[field.key] ?? current;
              return (
                <label key={field.key} className="block">
                  <span className="mb-1.5 block text-sm font-medium">{field.label}</span>
                  <div className="flex gap-2">
                    <input
                      value={value}
                      onChange={(event) => setDrafts((prev) => ({ ...prev, [field.key]: event.target.value }))}
                      placeholder={field.placeholder}
                      className="min-w-0 flex-1 rounded-md border bg-background px-3 py-2 text-sm"
                    />
                    <Button size="sm" disabled={busy === field.key || value.trim() === current} onClick={() => savePreference(field.key)}>
                      {busy === field.key ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
                    </Button>
                  </div>
                </label>
              );
            })}
          </CardContent>
        </Card>
      ) : canProposeAgency ? (
        <Card>
          <CardHeader>
            <CardTitle>{isAgencyScope ? "Propose agency memory" : "Add memory"} · {activeLabel}</CardTitle>
            <CardDescription>
              {isAgencyScope
                ? "Agency proposals are audited and wait for confirmation before teammates or assistants can use them."
                : "Save one confirmed fact to this scope. Pending suggestions still wait for your confirm."}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Key</span>
              <input
                value={newKey}
                onChange={(event) => setNewKey(event.target.value)}
                placeholder="e.g. preferred_area"
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Category</span>
              <select
                value={newCategory}
                onChange={(event) => setNewCategory(event.target.value)}
                className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              >
                {CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
              </select>
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1.5 block text-sm font-medium">Value</span>
              <div className="flex gap-2">
                <input
                  value={newValue}
                  onChange={(event) => setNewValue(event.target.value)}
                  placeholder="What should the assistant remember?"
                  className="min-w-0 flex-1 rounded-md border bg-background px-3 py-2 text-sm"
                />
                <Button size="sm" disabled={busy === "new-memory" || !newKey.trim() || !newValue.trim()} onClick={() => saveGeneric()}>
                  {busy === "new-memory" ? <Loader2 className="h-4 w-4 animate-spin" /> : isAgencyScope ? "Propose" : "Save"}
                </Button>
              </div>
            </label>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Propose agency memory · {activeLabel}</CardTitle>
            <CardDescription>Read-only: ask an admin for agency sharing permission to propose changes.</CardDescription>
          </CardHeader>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div>
            <CardTitle>Pending suggestions</CardTitle>
            <CardDescription>
              {isAgencyScope
                ? "Agency proposals from permitted agents. Nothing here reaches teammates or assistants until confirmed."
                : "Facts picked up from chat. Nothing here reaches an assistant until you confirm."}
            </CardDescription>
          </div>
          <div className="flex items-center gap-1">
            <Button size="xs" variant="outline" disabled={busy === "consolidate"} onClick={() => void consolidate()}>
              {busy === "consolidate" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
              Consolidate now
            </Button>
            <Button variant="ghost" size="icon" onClick={() => void load()} aria-label="Refresh memory"><RefreshCw className="h-4 w-4" /></Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {pending.length === 0 && <p className="text-sm text-muted-foreground">No suggestions waiting for review in {activeLabel}.</p>}
          {pending.map((memory) => (
            <div key={memory.id} className="rounded-lg border p-3">
              <p className="break-words text-sm font-medium">{displayValue(memory.value)}</p>
              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <span>{memory.key} · confidence {Math.round(memory.confidence * 100)}%</span>
                <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                  {memory.namespace === "AGENCY_WORK" ? <><Building2 className="mr-1 h-2.5 w-2.5" /> Agency shared</> : scopeLabel(memory.namespace)}
                </Badge>
                {memory.namespace === "AGENCY_WORK" && (
                  <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">Agency proposal</Badge>
                )}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="xs" disabled={busy === memory.id} onClick={() => mutate(memory.id, { confirm: true })}>
                  <CheckCircle2 className="h-3 w-3" /> {memory.namespace === "AGENCY_WORK" ? "Confirm & share" : "Confirm"}
                </Button>
                <Button size="xs" variant="outline" disabled={busy === memory.id} onClick={() => mutate(memory.id, {}, "DELETE")}><Trash2 className="h-3 w-3" /> Discard</Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Active memory · {activeLabel}</CardTitle>
          <CardDescription>Confirmed facts visible to the assistant for this scope. Delete removes them from future answers.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {active.length === 0 && <p className="text-sm text-muted-foreground">No active memory yet.</p>}
          {active.map((memory) => (
            <div key={memory.id} className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="break-words text-sm font-medium">{displayValue(memory.value)}</p>
                <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <span>{memory.key}</span>
                  <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                    {memory.namespace === "AGENCY_WORK"
                      ? <><Building2 className="mr-1 h-2.5 w-2.5" /> Agency shared</>
                      : memory.namespace === "AGENT_WORK"
                        ? "Agent memory"
                        : scopeLabel(memory.namespace)}
                  </Badge>
                  <span>updated {formatDate(memory.updatedAt)}{memory.expiresAt ? ` · expires ${formatDate(memory.expiresAt)}` : ""}</span>
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button size="xs" variant="outline" disabled={busy === memory.id} onClick={() => mutate(memory.id, { undo: true })}><Undo2 className="h-3 w-3" /> Undo</Button>
                <Button size="xs" variant="ghost" disabled={busy === memory.id} onClick={() => mutate(memory.id, {}, "DELETE")}><Trash2 className="h-3 w-3" /> Delete</Button>
              </div>
            </div>
          ))}
          {stale.length > 0 && (
            <div className="space-y-2 border-t pt-3">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Stale facts</p>
              {stale.map((memory) => (
                <div key={memory.id} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                  <div className="min-w-0">
                    <p className="break-words text-sm">{displayValue(memory.value)}</p>
                    <Badge variant="secondary">expired</Badge>
                  </div>
                  <Button size="xs" variant="outline" disabled={busy === memory.id} onClick={() => mutate(memory.id, { confirm: true })}>Renew</Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Memory used in recent answers</CardTitle>
          <CardDescription>See which saved facts reached your assistant. Mark a fact relevant, not relevant, or correct it.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {sourceEvents.length === 0 && <p className="text-sm text-muted-foreground">No memory has been used in a recent answer yet.</p>}
          {sourceEvents.slice(0, 3).map((event) => (
            <div key={event.id} className="space-y-2">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Answer · {formatDate(event.createdAt)}</p>
              {event.sources.map((source) => (
                <div key={`${event.id}:${source.id}`} className="rounded-lg border p-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-medium">{displaySourceValue(source.value)}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <span>{source.key} · {source.layer === "core" ? "pinned" : "relevant"}{feedback[source.id] ? ` · feedback: ${feedback[source.id].replaceAll("_", " ")}` : ""}</span>
                        <Badge variant="outline" className="h-4 px-1.5 text-[10px]">{scopeLabel(source.namespace)}</Badge>
                      </p>
                      <details className="mt-1 text-xs text-muted-foreground">
                        <summary className="cursor-pointer">Why this memory</summary>
                        <p className="mt-1">{source.why}</p>
                      </details>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-1.5">
                      <Button size="xs" variant={feedback[source.id] === "relevant" ? "default" : "outline"} disabled={busy === `feedback:${source.id}`} onClick={() => void giveFeedback(source.id, "relevant")}>
                        <ThumbsUp className="h-3 w-3" /> Relevant
                      </Button>
                      <Button size="xs" variant={feedback[source.id] === "not_relevant" ? "default" : "outline"} disabled={busy === `feedback:${source.id}`} onClick={() => void giveFeedback(source.id, "not_relevant")}>
                        <ThumbsDown className="h-3 w-3" /> Not relevant
                      </Button>
                      <Button size="xs" variant="ghost" disabled={busy === `feedback:${source.id}`} onClick={() => { setCorrecting(source.id); setCorrection(source.value); }}>
                        <Pencil className="h-3 w-3" /> Correct
                      </Button>
                    </div>
                  </div>
                  {correcting === source.id && (
                    <div className="mt-2 flex flex-wrap gap-2 border-t pt-2">
                      <input
                        aria-label="Corrected memory value"
                        value={correction}
                        onChange={(event) => setCorrection(event.target.value)}
                        className="min-w-0 flex-1 rounded-md border bg-background px-3 py-1.5 text-sm"
                      />
                      <Button size="xs" disabled={busy === `feedback:${source.id}`} onClick={() => void saveCorrection(source.id)}>Save correction</Button>
                      <Button size="xs" variant="ghost" disabled={busy === `feedback:${source.id}`} onClick={() => { setCorrecting(null); setCorrection(""); }}>Cancel</Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
