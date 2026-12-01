"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Database, ExternalLink, Loader2, Pencil, Plus, ShieldAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { EmptyState } from "@/components/shared/empty-state";
import { PageGuide } from "@/components/shared/page-guide";
import { formatDateTime, timeAgo, labelize } from "@/lib/format";

export type SourceRow = {
  name: string;
  type: string;
  url: string;
  method: string;
  accessLevel: string;
  status: string;
  notes: string | null;
  reliability: number;
  recordsCollected: number;
  lastCheckedAt: string | null;
  lastSyncAt: string | null;
  createdAt: string;
};

const TYPES = ["GOVERNMENT", "PORTAL", "BANK", "NEWS"];
const METHODS = ["RSS", "API", "CRAWL", "MANUAL"];
const ACCESS_LEVELS = ["PUBLIC", "LICENSED", "RESTRICTED"];

const ACCESS_BADGE: Record<string, string> = {
  PUBLIC: "border-emerald-600/40 text-emerald-700",
  LICENSED: "border-transparent bg-charcoal text-white",
  RESTRICTED: "border-destructive/40 text-destructive",
};

const STATUS_BADGE: Record<string, string> = {
  ACTIVE: "border-transparent bg-emerald-700 text-white",
  INACTIVE: "border-transparent bg-muted text-muted-foreground",
  BLOCKED: "border-destructive/40 text-destructive",
};

const TYPE_BADGE: Record<string, string> = {
  GOVERNMENT: "border-transparent bg-charcoal text-white",
  PORTAL: "",
  BANK: "border-bronze-100 bg-bronze-50 text-bronze-dark",
  NEWS: "border-transparent bg-muted text-muted-foreground",
};

/** Source names can contain slashes/parentheses — double-encode for the path, pass ?name= as a safety net. */
function sourcePath(name: string): string {
  return `/api/admin/sources/${encodeURIComponent(encodeURIComponent(name))}?name=${encodeURIComponent(name)}`;
}

/** Descriptive trust bands shown under the reliability slider. */
function reliabilityBand(v: number): string {
  if (v >= 90) return "Official / verified — top authority (e.g. NAPIC, BNM). Wins when sources disagree.";
  if (v >= 70) return "High — trusted for market data and cited without extra cross-checks.";
  if (v >= 40) return "Moderate — usable, but copilots cross-check it against higher-ranked sources.";
  return "Low — background context only; never the primary basis for a claim.";
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

type FormState = {
  name: string; url: string; type: string; method: string;
  accessLevel: string; status: string; notes: string; reliability: string;
};

const EMPTY_FORM: FormState = {
  name: "", url: "https://", type: "NEWS", method: "RSS",
  accessLevel: "PUBLIC", status: "ACTIVE", notes: "", reliability: "95",
};

function formFromRow(row: SourceRow): FormState {
  return {
    name: row.name, url: row.url, type: row.type, method: row.method,
    accessLevel: row.accessLevel, status: row.status, notes: row.notes ?? "", reliability: String(row.reliability),
  };
}

export function SourcesManager({ initialItems }: { initialItems: SourceRow[] }) {
  const [items, setItems] = useState<SourceRow[]>(initialItems);
  const [editing, setEditing] = useState<"new" | SourceRow | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState<string | null>(null);
  const mounted = useRef(false);

  const load = useCallback(async () => {
    try {
      const data = await apiJson<{ items: SourceRow[] }>("/api/admin/sources?pageSize=100");
      setItems(data.items);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load sources");
    }
  }, []);

  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    load();
  }, [load]);

  function openNew() {
    setForm({ ...EMPTY_FORM });
    setEditing("new");
  }

  function openEdit(row: SourceRow) {
    setForm(formFromRow(row));
    setEditing(row);
  }

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function save() {
    if (!form.name.trim()) { toast.error("Name is required"); return; }
    if (!form.url.trim().startsWith("https://")) { toast.error("URL must start with https://"); return; }
    const reliability = Number(form.reliability);
    if (Number.isNaN(reliability) || reliability < 0 || reliability > 100) { toast.error("Reliability must be between 0 and 100"); return; }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        url: form.url.trim(),
        type: form.type,
        method: form.method,
        accessLevel: form.accessLevel,
        status: form.status,
        notes: form.notes.trim() || null,
        reliability,
      };
      if (editing === "new") {
        await apiJson("/api/admin/sources", { method: "POST", body: JSON.stringify(payload) });
        toast.success(`Source created: ${payload.name}`);
      } else if (editing) {
        await apiJson(sourcePath(editing.name), { method: "PATCH", body: JSON.stringify(payload) });
        toast.success(`Source updated: ${form.name.trim()}`);
      }
      setEditing(null);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(row: SourceRow, active: boolean) {
    const status = active ? "ACTIVE" : "INACTIVE";
    try {
      const data = await apiJson<{ item: SourceRow }>(sourcePath(row.name), {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setItems((list) => list.map((s) => (s.name === row.name ? { ...s, ...data.item } : s)));
      toast.success(`${row.name}: ${labelize(status)}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Status update failed");
    }
  }

  async function checkNow(row: SourceRow) {
    setChecking(row.name);
    try {
      const data = await apiJson<{ ok: boolean; reachable: boolean; status: string }>(
        `/api/admin/sources/${encodeURIComponent(encodeURIComponent(row.name))}/sync`,
        { method: "POST" }
      );
      const refreshed = await apiJson<{ items: SourceRow[] }>("/api/admin/sources?pageSize=100");
      setItems(refreshed.items);
      if (data.reachable) {
        toast.success(`Source check: ${row.name} — reachable`);
      } else {
        toast.warning(`Source check: ${row.name} — unreachable`, {
          description: "Status set to INACTIVE until the next successful check.",
        });
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Check failed");
    } finally {
      setChecking(null);
    }
  }

  const editingRow = editing && editing !== "new" ? editing : null;

  return (
    <div className="flex flex-col gap-4">
      <PageGuide
        storageKey="sources"
        step={1}
        pipelineSteps={["Research Sources", "Copilots", "Workflows", "Approval Center", "Published content"]}
        intro="Research sources are the whitelist of websites the AI copilots may consult — you decide what the AI is allowed to read."
        entries={[
          { q: "What does this page do?", a: "Register the publications, government portals and banks the research copilots trust. When a copilot searches the web, it prefers results from the sources marked Active here and counts every record it collects from them." },
          { q: "What do the access levels mean?", a: "Public — free to consult and automate collection. Licensed (e.g. BRICKZ.my) — allowed, but bulk retrieval requires an active subscription. Restricted (e.g. iProperty, PropertyGuru) — research targets only; automated access is never attempted without a signed data agreement." },
          { q: "Active / Inactive / Blocked?", a: "Active sources participate in automated research. Inactive is temporarily switched off (the Check now button also flips unreachable sources to Inactive automatically). Blocked means do not use at all." },
          { q: "Check now vs automatic?", a: "Check now pings the source URL immediately and records reachability. The research copilots also update 'Checked' and 'Records' naturally as part of their runs — a source that was never synced simply has not been consulted yet." },
          { q: "What happens when you save?", a: "The source is available to copilots on their very next run — no restart needed. Existing drafts and approvals are unaffected." },
        ]}
        next={{ text: "Copilots consume these sources — configure who reads them.", href: "/admin/copilots", label: "Open Copilots" }}
      />

      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-foreground">{items.length} sources</span>
        <Button onClick={openNew} className="ml-auto h-9">
          <Plus className="h-4 w-4" /> New source
        </Button>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={Database}
          title="No research sources"
          description="Add the publications and official portals the research agents may consult."
          action={<Button onClick={openNew}><Plus className="h-4 w-4" /> New source</Button>}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
          <Table className="min-w-[1040px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-[22%]">Name</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>URL</TableHead>
                <TableHead>Method</TableHead>
                <TableHead>Access</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">
                  <span title="Trust score used to rank information when multiple sources report the same fact (0–100)">Reliability</span>
                </TableHead>
                <TableHead className="text-right">
                  <span title="Number of records the research copilots have collected from this source during real runs — grows automatically as runs happen">Records collected</span>
                </TableHead>
                <TableHead>
                  <span title="Checked = last reachability probe (manual or by a run). Synced = last time a run collected records from this source">Checked / Synced</span>
                </TableHead>
                <TableHead className="w-[150px] text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((row) => (
                <TableRow key={row.name}>
                  <TableCell>
                    <p className="max-w-[200px] truncate text-sm font-medium" title={row.name}>{row.name}</p>
                    {row.notes && <p className="mt-0.5 max-w-[200px] truncate text-xs text-muted-foreground" title={row.notes}>{row.notes}</p>}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={TYPE_BADGE[row.type]}>{labelize(row.type)}</Badge>
                  </TableCell>
                  <TableCell>
                    <a
                      href={row.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex max-w-[190px] items-center gap-1 truncate text-xs text-bronze-dark hover:underline"
                      title={row.url}
                    >
                      <span className="truncate">{row.url.replace(/^https:\/\//, "")}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="font-mono text-[10px]">{row.method}</Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={ACCESS_BADGE[row.accessLevel]}>{labelize(row.accessLevel)}</Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={row.status === "ACTIVE"}
                        onCheckedChange={(v) => toggleStatus(row, v)}
                        aria-label={`Toggle ${row.name} active state`}
                      />
                      <Badge variant="outline" className={STATUS_BADGE[row.status]}>{labelize(row.status)}</Badge>
                    </div>
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs">{Math.round(row.reliability)}%</TableCell>
                  <TableCell className="text-right font-mono text-xs">{row.recordsCollected.toLocaleString("en-MY")}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    <p title={row.lastCheckedAt ? formatDateTime(row.lastCheckedAt) : ""}>Checked {row.lastCheckedAt ? timeAgo(row.lastCheckedAt) : "—"}</p>
                    <p title={row.lastSyncAt ? formatDateTime(row.lastSyncAt) : ""}>Synced {row.lastSyncAt ? timeAgo(row.lastSyncAt) : "—"}</p>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      <Button variant="outline" size="sm" className="h-8" onClick={() => openEdit(row)}>
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </Button>
                      <Button variant="outline" size="sm" className="h-8" disabled={checking === row.name} onClick={() => checkNow(row)}>
                        {checking === row.name ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                        Check now
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Compliance note */}
      <Alert className="border-bronze-100 bg-bronze-50/60">
        <ShieldAlert className="h-4 w-4 text-bronze-dark" />
        <AlertDescription className="text-sm text-bronze-dark">
          Restricted sources are research targets only — no automated access without a data agreement. Licensed feeds (e.g. BRICKZ.my) require an active subscription for bulk retrieval.
        </AlertDescription>
      </Alert>

      {/* Editor dialog */}
      <Dialog open={editing !== null} onOpenChange={(o) => { if (!o) setEditing(null); }}>
        <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto scrollbar-thin">
          <DialogHeader>
            <DialogTitle className="font-serif">{editingRow ? `Edit source: ${editingRow.name}` : "New research source"}</DialogTitle>
            <DialogDescription>
              Sources define what the research agents may consult. Access level controls whether automated collection is permitted.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="grid gap-1.5 md:col-span-2">
              <Label htmlFor="src-name">Name *</Label>
              <Input id="src-name" value={form.name} onChange={(e) => setField("name", e.target.value)} placeholder="e.g. NAPIC / JPPH" />
            </div>
            <div className="grid gap-1.5 md:col-span-2">
              <Label htmlFor="src-url">URL *</Label>
              <Input id="src-url" type="url" inputMode="url" value={form.url} onChange={(e) => setField("url", e.target.value)} className="font-mono text-xs" placeholder="https://..." />
              <p className="text-xs text-muted-foreground">Must start with https://</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="src-type">Type</Label>
              <Select value={form.type} onValueChange={(v) => setField("type", v)}>
                <SelectTrigger id="src-type" aria-label="Type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TYPES.map((t) => (
                    <SelectItem key={t} value={t}>{labelize(t)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="src-method">Method</Label>
              <Select value={form.method} onValueChange={(v) => setField("method", v)}>
                <SelectTrigger id="src-method" aria-label="Method"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {METHODS.map((m) => (
                    <SelectItem key={m} value={m}>{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="src-access">Access level</Label>
              <Select value={form.accessLevel} onValueChange={(v) => setField("accessLevel", v)}>
                <SelectTrigger id="src-access" aria-label="Access level"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ACCESS_LEVELS.map((a) => (
                    <SelectItem key={a} value={a}>{labelize(a)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="src-status">Status</Label>
              <Select value={form.status} onValueChange={(v) => setField("status", v)}>
                <SelectTrigger id="src-status" aria-label="Status"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ACTIVE">Active</SelectItem>
                  <SelectItem value="INACTIVE">Inactive</SelectItem>
                  <SelectItem value="BLOCKED">Blocked</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5 md:col-span-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="src-reliability">Reliability</Label>
                <span className="rounded-md border bg-muted/40 px-2 py-0.5 font-mono text-xs tabular-nums">
                  {Math.round(Number(form.reliability) || 0)}%
                </span>
              </div>
              <Slider
                id="src-reliability"
                aria-label="Reliability score"
                min={0}
                max={100}
                step={1}
                value={[Math.min(100, Math.max(0, Math.round(Number(form.reliability) || 0)))]}
                onValueChange={(v) => setField("reliability", String(v[0] ?? 0))}
              />
              <p className="text-xs text-muted-foreground">{reliabilityBand(Math.round(Number(form.reliability) || 0))}</p>
            </div>
            <div className="grid gap-1.5 md:col-span-2">
              <Label htmlFor="src-notes">Notes</Label>
              <Textarea id="src-notes" rows={3} value={form.notes} onChange={(e) => setField("notes", e.target.value)} placeholder="Licensing, coverage and usage constraints" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)} disabled={saving}>Cancel</Button>
            <Button onClick={save} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingRow ? "Save changes" : "Create source"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
