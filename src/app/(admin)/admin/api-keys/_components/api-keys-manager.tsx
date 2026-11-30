"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Ban, CalendarPlus, Copy, KeyRound, Loader2, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Switch } from "@/components/ui/switch";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDate, formatDateTime, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

type OwnerType = "USER" | "AGENT" | "ADMIN";

type ApiKeyRow = {
  id: string;
  name: string;
  ownerType: OwnerType;
  ownerId: string;
  prefix: string;
  scopes: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
  lastUsedIp: string | null;
  requestCount: number;
  createdAt: string;
  owner: { name: string; email: string; role: string; status: string; agentStatus: string };
};

type SubscriptionRow = {
  id: string;
  ownerType: string;
  ownerId: string;
  plan: string;
  status: "ACTIVE" | "CANCELLED";
  startedAt: string;
  expiresAt: string;
  grantedBy: string | null;
  note: string | null;
  owner: { name: string; email: string };
};

type CatalogEntry = { resource: string; description: string };

type ApiKeysData = {
  keys: ApiKeyRow[];
  subscriptions: SubscriptionRow[];
  catalog: CatalogEntry[];
  disabledResources?: string[];
};

/** The API returns scopes as a string — tolerate "*" alone, a JSON array string, or comma-separated values. */
function parseScopes(raw: string): string[] {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (trimmed === "*") return ["*"];
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    // not JSON — fall through to comma-separated parsing
  }
  return trimmed
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function OwnerTypeBadge({ type }: { type: OwnerType }) {
  if (type === "USER") return <Badge variant="secondary">{type}</Badge>;
  if (type === "AGENT") return <Badge>{type}</Badge>;
  return (
    <Badge variant="outline" className="border-destructive/40 bg-destructive/10 text-destructive">
      {type}
    </Badge>
  );
}

export function ApiKeysManager() {
  const [data, setData] = useState<ApiKeysData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingKeyId, setPendingKeyId] = useState<string | null>(null);
  const [pendingSubId, setPendingSubId] = useState<string | null>(null);
  const [pendingResource, setPendingResource] = useState<string | null>(null);

  // Issue API Key dialog
  const [issueOpen, setIssueOpen] = useState(false);
  const [issuePending, setIssuePending] = useState(false);
  const [keyName, setKeyName] = useState("");
  const [ownerType, setOwnerType] = useState<OwnerType>("USER");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [selectedScopes, setSelectedScopes] = useState<string[]>(["*"]);
  const [issuedPlaintext, setIssuedPlaintext] = useState<string | null>(null);

  // Grant / Extend subscription dialog
  const [grantOpen, setGrantOpen] = useState(false);
  const [grantPending, setGrantPending] = useState(false);
  const [grantEmail, setGrantEmail] = useState("");
  const [grantMonths, setGrantMonths] = useState("12");
  const [grantNote, setGrantNote] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/api-keys");
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || "Failed to load API keys.");
      setData(json as ApiKeysData);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Failed to load API keys.";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const keys = data?.keys ?? [];
  const subscriptions = data?.subscriptions ?? [];
  const catalog = data?.catalog ?? [];
  const disabledResources = data?.disabledResources ?? [];

  const scopeOptions = useMemo(() => {
    const options: { value: string; description: string }[] = [];
    for (const entry of catalog) {
      options.push({ value: `${entry.resource}:read`, description: entry.description });
      options.push({ value: `${entry.resource}:write`, description: entry.description });
    }
    return options;
  }, [catalog]);

  const allScopes = selectedScopes.includes("*");

  function toggleAllScopes() {
    setSelectedScopes((prev) => (prev.includes("*") ? [] : ["*"]));
  }

  function toggleScope(scope: string) {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope],
    );
  }

  function openIssueDialog() {
    setKeyName("");
    setOwnerType("USER");
    setOwnerEmail("");
    setSelectedScopes(["*"]);
    setIssuedPlaintext(null);
    setIssueOpen(true);
  }

  function handleIssueOpenChange(open: boolean) {
    setIssueOpen(open);
    if (!open) setIssuedPlaintext(null); // never keep the plaintext around after closing
  }

  async function copyKey() {
    if (!issuedPlaintext) return;
    try {
      await navigator.clipboard.writeText(issuedPlaintext);
      toast.success("Copied");
    } catch {
      toast.error("Copy failed. Select the key text and copy it manually.");
    }
  }

  async function submitIssueKey() {
    const name = keyName.trim();
    const email = ownerEmail.trim();
    if (!name) {
      toast.error("Key name is required.");
      return;
    }
    if (!email) {
      toast.error("Owner email is required.");
      return;
    }
    if (selectedScopes.length === 0) {
      toast.error("Select at least one scope.");
      return;
    }
    setIssuePending(true);
    try {
      const res = await fetch("/api/admin/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ownerType, ownerEmail: email, name, scopes: selectedScopes }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error || "Failed to issue API key.");
        return;
      }
      setIssuedPlaintext(json?.plaintext ?? null);
    } finally {
      setIssuePending(false);
    }
  }

  function handleIssuedDone() {
    setIssueOpen(false);
    setIssuedPlaintext(null);
    void load();
  }

  async function revokeKey(key: ApiKeyRow) {
    if (
      !window.confirm(
        `Revoke "${key.name}"? Any request using this key will be rejected immediately.`,
      )
    ) {
      return;
    }
    setPendingKeyId(key.id);
    try {
      const res = await fetch(`/api/admin/api-keys/${key.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error || "Failed to revoke key.");
        return;
      }
      toast.success("API key revoked");
      await load();
    } finally {
      setPendingKeyId(null);
    }
  }

  function openGrantDialog() {
    setGrantEmail("");
    setGrantMonths("12");
    setGrantNote("");
    setGrantOpen(true);
  }

  async function submitGrant() {
    const email = grantEmail.trim();
    const months = Number.parseInt(grantMonths, 10);
    if (!email) {
      toast.error("Owner email is required.");
      return;
    }
    if (Number.isNaN(months) || months < 1 || months > 60) {
      toast.error("Months must be between 1 and 60.");
      return;
    }
    setGrantPending(true);
    try {
      const res = await fetch("/api/admin/api-subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "grant",
          ownerEmail: email,
          months,
          note: grantNote.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error || "Failed to grant subscription.");
        return;
      }
      const expiresAt = json?.subscription?.expiresAt as string | undefined;
      toast.success(
        expiresAt ? `Subscription active until ${formatDate(expiresAt)}` : "Subscription granted",
      );
      setGrantOpen(false);
      await load();
    } finally {
      setGrantPending(false);
    }
  }

  async function cancelSubscription(sub: SubscriptionRow) {
    if (!window.confirm(`Cancel the ${sub.plan} subscription for ${sub.owner.email}?`)) {
      return;
    }
    setPendingSubId(sub.id);
    try {
      const res = await fetch("/api/admin/api-subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel", ownerEmail: sub.owner.email }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error || "Failed to cancel subscription.");
        return;
      }
      toast.success("Subscription cancelled");
      await load();
    } finally {
      setPendingSubId(null);
    }
  }

  async function toggleResource(resource: string, enabled: boolean) {
    setPendingResource(resource);
    try {
      const res = await fetch("/api/admin/api-resources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resource, enabled }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error || "Failed to update resource.");
        return;
      }
      toast.success(
        enabled
          ? `Resource "${resource}" is now open to every valid key`
          : `Resource "${resource}" is now disabled for every key`,
      );
      await load();
    } finally {
      setPendingResource(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* page header */}
      <div>
        <h1 className="font-serif text-2xl font-semibold tracking-tight">API Keys &amp; Subscriptions</h1>
        <p className="mt-1.5 max-w-3xl text-sm text-muted-foreground">
          Machine access for AI agents and partner integrations. USER and AGENT keys require an
          active paid subscription; ADMIN keys bypass subscription and rate limits.
        </p>
      </div>

      {!data ? (
        loading ? (
          <div className="flex items-center justify-center gap-2 rounded-lg border bg-card py-16 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading API keys…
          </div>
        ) : (
          <EmptyState
            icon={ShieldAlert}
            title="Failed to load API keys"
            description={error ?? "Something went wrong. Please try again."}
            action={<Button onClick={() => void load()}>Retry</Button>}
          />
        )
      ) : (
        <>
          {/* API Resources card — global on/off switches */}
          <Card>
            <CardHeader>
              <CardTitle>API Resources</CardTitle>
              <CardDescription>
                Globally open or close each API resource. Disabled resources are rejected for every
                key (ADMIN included) with 403 RESOURCE_DISABLED and hidden from the /api/v1
                discovery listing.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col divide-y rounded-lg border">
                {catalog.map((entry) => {
                  const enabled = !disabledResources.includes(entry.resource);
                  return (
                    <div
                      key={entry.resource}
                      className="flex items-center justify-between gap-4 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 text-sm font-medium">
                          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
                            {entry.resource}
                          </code>
                          <Badge variant={enabled ? "secondary" : "destructive"}>
                            {enabled ? "Open" : "Closed"}
                          </Badge>
                        </p>
                        <p className="mt-1 truncate text-xs text-muted-foreground">
                          {entry.description} — scopes {entry.resource}:read / {entry.resource}:write
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="hidden text-xs text-muted-foreground sm:inline">
                          {enabled ? "Enabled" : "Disabled"}
                        </span>
                        <Switch
                          checked={enabled}
                          disabled={pendingResource === entry.resource}
                          onCheckedChange={(checked) => void toggleResource(entry.resource, checked)}
                          aria-label={`${enabled ? "Disable" : "Enable"} API resource ${entry.resource}`}
                        />
                      </div>
                    </div>
                  );
                })}
                {catalog.length === 0 && (
                  <p className="px-4 py-6 text-center text-sm text-muted-foreground">
                    No API resources registered.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* API Keys card */}
          <Card>
            <CardHeader>
              <CardTitle>API Keys</CardTitle>
              <CardDescription>
                Bearer tokens for machine-to-machine calls. Keys are stored hashed — only the
                prefix is ever shown.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  {keys.length} {keys.length === 1 ? "key" : "keys"}
                  {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                </p>
                <Button className="bg-bronze text-white hover:bg-bronze-dark" onClick={openIssueDialog}>
                  <KeyRound className="h-4 w-4" /> Issue API Key
                </Button>
              </div>

              {keys.length === 0 ? (
                <div className="rounded-lg border border-dashed bg-muted/30 px-6 py-10 text-center text-sm text-muted-foreground">
                  No API keys issued yet. Use Issue API Key to create the first one.
                </div>
              ) : (
                <div className="max-h-96 overflow-y-auto rounded-lg border">
                  <Table className="min-w-[920px]">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Name</TableHead>
                        <TableHead>Owner</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Key</TableHead>
                        <TableHead>Scopes</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Last used</TableHead>
                        <TableHead className="text-right">Requests</TableHead>
                        <TableHead className="text-right">
                          <span className="sr-only">Actions</span>
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {keys.map((k) => {
                        const scopes = parseScopes(k.scopes);
                        return (
                          <TableRow key={k.id} className={cn(k.revokedAt && "opacity-60")}>
                            <TableCell className="font-medium">{k.name}</TableCell>
                            <TableCell>
                              <p className="text-sm font-medium">{k.owner.name}</p>
                              <p className="text-xs text-muted-foreground">{k.owner.email}</p>
                            </TableCell>
                            <TableCell>
                              <OwnerTypeBadge type={k.ownerType} />
                            </TableCell>
                            <TableCell>
                              <code className="font-mono text-xs text-muted-foreground">{k.prefix}…</code>
                            </TableCell>
                            <TableCell>
                              {scopes.includes("*") ? (
                                <Badge variant="secondary">All scopes</Badge>
                              ) : scopes.length > 0 ? (
                                <div className="flex max-w-[220px] flex-wrap gap-1">
                                  {scopes.map((s) => (
                                    <Badge key={s} variant="outline" className="font-mono text-[10px]">
                                      {s}
                                    </Badge>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-xs text-muted-foreground">—</span>
                              )}
                            </TableCell>
                            <TableCell>
                              {k.revokedAt ? (
                                <Badge variant="destructive">Revoked</Badge>
                              ) : (
                                <Badge>Active</Badge>
                              )}
                            </TableCell>
                            <TableCell
                              className="text-xs text-muted-foreground"
                              title={k.lastUsedAt ? formatDateTime(k.lastUsedAt) : undefined}
                            >
                              {k.lastUsedAt ? timeAgo(k.lastUsedAt) : "Never"}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {k.requestCount.toLocaleString("en-MY")}
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-destructive hover:text-destructive"
                                disabled={k.revokedAt != null || pendingKeyId === k.id}
                                onClick={() => void revokeKey(k)}
                              >
                                {pendingKeyId === k.id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Ban className="h-4 w-4" aria-hidden="true" />
                                )}
                                Revoke
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Subscriptions card */}
          <Card>
            <CardHeader>
              <CardTitle>Subscriptions</CardTitle>
              <CardDescription>
                Paid plans that unlock machine access for USER and AGENT accounts. Cancelling keeps
                the record but stops renewal.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  {subscriptions.length} {subscriptions.length === 1 ? "subscription" : "subscriptions"}
                  {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                </p>
                <Button variant="outline" onClick={openGrantDialog}>
                  <CalendarPlus className="h-4 w-4" aria-hidden="true" /> Grant / Extend
                </Button>
              </div>

              {subscriptions.length === 0 ? (
                <div className="rounded-lg border border-dashed bg-muted/30 px-6 py-10 text-center text-sm text-muted-foreground">
                  No subscriptions granted yet. Use Grant / Extend to add the first one.
                </div>
              ) : (
                <div className="max-h-96 overflow-y-auto rounded-lg border">
                  <Table className="min-w-[680px]">
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Owner</TableHead>
                        <TableHead>Plan</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Expires</TableHead>
                        <TableHead>Note</TableHead>
                        <TableHead className="text-right">
                          <span className="sr-only">Actions</span>
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {subscriptions.map((sub) => {
                        const expired = new Date(sub.expiresAt).getTime() < Date.now();
                        return (
                          <TableRow key={sub.id}>
                            <TableCell>
                              <p className="text-sm font-medium">{sub.owner.name}</p>
                              <p className="text-xs text-muted-foreground">{sub.owner.email}</p>
                            </TableCell>
                            <TableCell>
                              <Badge variant="secondary">{sub.plan}</Badge>
                            </TableCell>
                            <TableCell>
                              {sub.status === "ACTIVE" ? (
                                <Badge>Active</Badge>
                              ) : (
                                <Badge variant="outline">Cancelled</Badge>
                              )}
                            </TableCell>
                            <TableCell className="text-sm">
                              {formatDate(sub.expiresAt)}
                              {sub.status === "ACTIVE" && expired && (
                                <span className="ml-1 text-xs text-muted-foreground">(expired)</span>
                              )}
                            </TableCell>
                            <TableCell
                              className="max-w-[200px] truncate text-xs text-muted-foreground"
                              title={sub.note ?? undefined}
                            >
                              {sub.note ?? "—"}
                            </TableCell>
                            <TableCell className="text-right">
                              {sub.status === "ACTIVE" ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-destructive hover:text-destructive"
                                  disabled={pendingSubId === sub.id}
                                  onClick={() => void cancelSubscription(sub)}
                                >
                                  {pendingSubId === sub.id && (
                                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                  )}
                                  Cancel
                                </Button>
                              ) : (
                                <span className="text-xs text-muted-foreground">—</span>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {/* Issue API Key dialog */}
      <Dialog open={issueOpen} onOpenChange={handleIssueOpenChange}>
        <DialogContent className="sm:max-w-xl">
          {issuedPlaintext ? (
            <>
              <DialogHeader>
                <DialogTitle>API key issued</DialogTitle>
                <DialogDescription>
                  The key was created for {ownerEmail.trim() || "the account"}. Store it in your
                  secret manager now.
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-3">
                <div className="flex items-start gap-2">
                  <code className="min-w-0 flex-1 break-all rounded-md border bg-muted px-3 py-2.5 font-mono text-xs leading-relaxed">
                    {issuedPlaintext}
                  </code>
                  <Button variant="outline" size="sm" className="shrink-0" onClick={() => void copyKey()}>
                    <Copy className="h-4 w-4" aria-hidden="true" /> Copy
                  </Button>
                </div>
                <p className="text-xs font-medium text-destructive">
                  Copy this key now. It is stored hashed and cannot be shown again.
                </p>
              </div>
              <DialogFooter>
                <Button onClick={handleIssuedDone}>Done</Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Issue API Key</DialogTitle>
                <DialogDescription>
                  Creates a bearer token for an existing account. The owner email must already have
                  the selected role.
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="api-key-name">Key name</Label>
                  <Input
                    id="api-key-name"
                    value={keyName}
                    onChange={(e) => setKeyName(e.target.value)}
                    placeholder="e.g. Valuation bot"
                    autoComplete="off"
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="api-key-owner-type">Owner type</Label>
                    <Select value={ownerType} onValueChange={(value) => setOwnerType(value as OwnerType)}>
                      <SelectTrigger id="api-key-owner-type" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="USER">USER</SelectItem>
                        <SelectItem value="AGENT">AGENT</SelectItem>
                        <SelectItem value="ADMIN">ADMIN</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="api-key-owner-email">Owner email</Label>
                    <Input
                      id="api-key-owner-email"
                      type="email"
                      value={ownerEmail}
                      onChange={(e) => setOwnerEmail(e.target.value)}
                      placeholder="account@example.com"
                      autoComplete="off"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  <Label>Scopes</Label>
                  <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border p-3">
                    <label
                      htmlFor="api-key-scope-all"
                      className="flex items-start gap-2.5 rounded-md p-1 hover:bg-muted/50"
                    >
                      <Checkbox
                        id="api-key-scope-all"
                        className="mt-0.5"
                        checked={allScopes}
                        onCheckedChange={toggleAllScopes}
                      />
                      <span className="flex flex-col">
                        <span className="text-sm font-medium">All scopes</span>
                        <span className="text-xs text-muted-foreground">
                          Unrestricted read and write access to every API resource.
                        </span>
                      </span>
                    </label>
                    <div className="my-1 border-t" role="separator" />
                    {scopeOptions.map((opt) => (
                      <label
                        key={opt.value}
                        htmlFor={`api-key-scope-${opt.value.replace(/[^a-zA-Z0-9-]/g, "_")}`}
                        className="flex items-start gap-2.5 rounded-md p-1 hover:bg-muted/50"
                      >
                        <Checkbox
                          id={`api-key-scope-${opt.value.replace(/[^a-zA-Z0-9-]/g, "_")}`}
                          className="mt-0.5"
                          checked={!allScopes && selectedScopes.includes(opt.value)}
                          disabled={allScopes}
                          onCheckedChange={() => toggleScope(opt.value)}
                        />
                        <span className="flex flex-col">
                          <span className="font-mono text-xs">{opt.value}</span>
                          <span className="text-xs text-muted-foreground">{opt.description}</span>
                        </span>
                      </label>
                    ))}
                    {scopeOptions.length === 0 && (
                      <p className="p-1 text-xs text-muted-foreground">
                        No API resources are defined yet.
                      </p>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {allScopes
                      ? "All scopes grants full access — individual scopes are disabled."
                      : "Select the individual scopes this key may use."}
                  </p>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setIssueOpen(false)}>
                  Cancel
                </Button>
                <Button
                  className="bg-bronze text-white hover:bg-bronze-dark"
                  disabled={issuePending || !keyName.trim() || !ownerEmail.trim() || selectedScopes.length === 0}
                  onClick={() => void submitIssueKey()}
                >
                  {issuePending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  Issue key
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Grant / Extend subscription dialog */}
      <Dialog open={grantOpen} onOpenChange={setGrantOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Grant / Extend subscription</DialogTitle>
            <DialogDescription>
              Grant a paid plan to an existing USER or AGENT account, or extend the current expiry
              by the given months.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="grant-email">Owner email</Label>
              <Input
                id="grant-email"
                type="email"
                value={grantEmail}
                onChange={(e) => setGrantEmail(e.target.value)}
                placeholder="account@example.com"
                autoComplete="off"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="grant-months">Months</Label>
              <Input
                id="grant-months"
                type="number"
                min={1}
                max={60}
                step={1}
                value={grantMonths}
                onChange={(e) => setGrantMonths(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                1 to 60 months. Extending adds to the current expiry date.
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="grant-note">Note (optional)</Label>
              <Input
                id="grant-note"
                value={grantNote}
                onChange={(e) => setGrantNote(e.target.value)}
                placeholder="e.g. Payment received via bank transfer"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setGrantOpen(false)}>
              Cancel
            </Button>
            <Button
              className="bg-bronze text-white hover:bg-bronze-dark"
              disabled={grantPending || !grantEmail.trim()}
              onClick={() => void submitGrant()}
            >
              {grantPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Grant
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
