"use client";

/**
 * [INPUT]: uses apiJson from @/lib/core/api-client against /api/account/memory routes
 * [OUTPUT]: renders the account memory screen: preference facts, drafts, confirm/undo/delete actions
 * [POS]: client island of app/(account)/account/home-search; no localStorage, all rows come from AiMemory
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, RefreshCw, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { formatDate } from "@/lib/core/format";

type Memory = {
  id: string;
  key: string;
  value: string;
  category: string;
  sourceType: string;
  confidence: number;
  status: string;
  namespace: string;
  expiresAt: string | null;
  updatedAt: string;
};

type Response = { memories: Memory[]; error?: string };

function displayValue(raw: string): string {
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === "string" ? parsed : JSON.stringify(parsed);
  } catch {
    return raw;
  }
}

const PREFERENCE_FIELDS = [
  { key: "home_search.areas", label: "Preferred areas", placeholder: "e.g. Cheras, Mont Kiara, Penang Island" },
  { key: "home_search.budget", label: "Budget", placeholder: "e.g. RM 500,000–750,000" },
  { key: "home_search.property_type", label: "Property type", placeholder: "e.g. condominium, landed, new launch" },
  { key: "home_search.deal_breaker", label: "Deal breaker", placeholder: "e.g. must have 3 bedrooms, near LRT" },
] as const;

export function HomeSearchMemoryForm() {
  const [memories, setMemories] = useState<Memory[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const data = await apiJson<Response>("/api/account/memory");
      setMemories(data.memories ?? []);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Could not load your memory"));
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const homeMemories = memories.filter((m) => m.namespace === "MEMBER_HOME_SEARCH");
  const active = homeMemories.filter((m) => m.status === "active");
  const pending = homeMemories.filter((m) => m.status === "draft");
  const stale = homeMemories.filter((m) => m.status === "expired");

  function fieldValue(key: string): string {
    const row = active.find((m) => m.key === key && m.namespace === "MEMBER_HOME_SEARCH");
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

  function mutate(id: string, body: Record<string, unknown>, method = "PATCH") {
    void run(id, async () => {
      await apiJson(`/api/account/memory/${id}`, { method, ...(method === "PATCH" ? { body: JSON.stringify(body) } : {}) });
    });
  }

  if (!loaded) {
    return <Card><CardContent className="flex items-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading your memory…</CardContent></Card>;
  }

  return (
    <div className="space-y-6">
      {error && <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      <Card>
        <CardHeader>
          <CardTitle>Your search preferences</CardTitle>
          <CardDescription>
            Saved to your account. Your AI assistant uses confirmed facts to give more relevant help.
          </CardDescription>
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

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div>
            <CardTitle>Pending suggestions</CardTitle>
            <CardDescription>Facts picked up from chat. Nothing here reaches your assistant until you confirm.</CardDescription>
          </div>
          <Button variant="ghost" size="icon" onClick={() => void load()} aria-label="Refresh memory"><RefreshCw className="h-4 w-4" /></Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {pending.length === 0 && <p className="text-sm text-muted-foreground">No suggestions waiting for review.</p>}
          {pending.map((memory) => (
            <div key={memory.id} className="rounded-lg border p-3">
              <p className="break-words text-sm font-medium">{displayValue(memory.value)}</p>
              <p className="mt-1 text-xs text-muted-foreground">{memory.key} · confidence {Math.round(memory.confidence * 100)}%</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="xs" disabled={busy === memory.id} onClick={() => mutate(memory.id, { confirm: true })}><CheckCircle2 className="h-3 w-3" /> Confirm</Button>
                <Button size="xs" variant="outline" disabled={busy === memory.id} onClick={() => mutate(memory.id, {}, "DELETE")}><Trash2 className="h-3 w-3" /> Discard</Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Active memory</CardTitle>
          <CardDescription>These facts are visible to your assistant. Delete removes them from future chats.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {active.length === 0 && <p className="text-sm text-muted-foreground">No active memory yet.</p>}
          {active.map((memory) => (
            <div key={memory.id} className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="break-words text-sm font-medium">{displayValue(memory.value)}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {memory.key} · {memory.namespace.replaceAll("_", " ").toLowerCase()} · updated {formatDate(memory.updatedAt)}
                  {memory.expiresAt ? ` · expires ${formatDate(memory.expiresAt)}` : ""}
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
    </div>
  );
}
