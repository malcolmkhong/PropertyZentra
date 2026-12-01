"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Coins, Loader2, Plus, RefreshCw, Search, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDateTime, labelize } from "@/lib/format";

export type CreditUserRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  credits: number; // sen
  createdAt: string;
};

export type CreditTxRow = {
  id: string;
  delta: number;
  balanceAfter: number;
  reason: string;
  note: string | null;
  orderId: string | null;
  createdAt: string;
  user: { name: string; email: string; role: string };
};

export type OrderRow = {
  id: string;
  gateway: string;
  reference: string;
  amountSen: number;
  creditsSen: number;
  status: string;
  providerRef: string | null;
  failureNote: string | null;
  createdAt: string;
  paidAt: string | null;
  user: { name: string; email: string; role: string };
};

const REASON_BADGE: Record<string, string> = {
  CHAT_USAGE: "border-transparent bg-muted text-muted-foreground",
  ADMIN_ADJUST: "border-bronze-100 bg-bronze-50 text-bronze-dark",
  PURCHASE: "border-transparent bg-emerald-700 text-white",
  WELCOME_GRANT: "border-transparent bg-charcoal text-white",
  REFUND: "border-transparent bg-destructive text-white",
};

const ORDER_STATUS_BADGE: Record<string, string> = {
  PENDING: "border-bronze-100 bg-bronze-50 text-bronze-dark",
  PAID: "border-transparent bg-emerald-700 text-white",
  FAILED: "border-transparent bg-destructive text-white",
  CANCELLED: "border-transparent bg-muted text-muted-foreground",
  EXPIRED: "border-transparent bg-muted text-muted-foreground",
};

function rm(sen: number): string {
  return `RM ${(sen / 100).toFixed(2)}`;
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export function CreditsManager({
  initialUsers,
  totalBalanceSen,
  userCount,
  initialTx,
  initialOrders,
}: {
  initialUsers: CreditUserRow[];
  totalBalanceSen: number;
  userCount: number;
  initialTx: CreditTxRow[];
  initialOrders: OrderRow[];
}) {
  const [users, setUsers] = useState(initialUsers);
  const [q, setQ] = useState("");
  const [totalSen, setTotalSen] = useState(totalBalanceSen);
  const [tx, setTx] = useState(initialTx);
  const [orders, setOrders] = useState(initialOrders);
  const [adjusting, setAdjusting] = useState<CreditUserRow | null>(null);
  const [delta, setDelta] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const mounted = useRef(false);

  const load = useCallback(async (query: string) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (query.trim()) qs.set("q", query.trim());
      const data = await apiJson<{ users: CreditUserRow[]; totalBalanceSen: number; userCount: number }>(`/api/admin/credits?${qs.toString()}`);
      setUsers(data.users);
      setTotalSen(data.totalBalanceSen);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load accounts");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    try {
      const data = await apiJson<{ transactions: CreditTxRow[]; orders: OrderRow[] }>("/api/admin/credits/history");
      setTx(data.transactions);
      setOrders(data.orders);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load history");
    }
  }, []);

  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    const t = setTimeout(() => load(q), 350);
    return () => clearTimeout(t);
  }, [q, load]);

  async function saveAdjust() {
    if (!adjusting) return;
    const value = Number(delta);
    if (!Number.isInteger(value) || value === 0) { toast.error("Enter a non-zero integer amount in sen (e.g. 1000 = RM 10.00)"); return; }
    setSaving(true);
    try {
      await apiJson("/api/admin/credits", {
        method: "POST",
        body: JSON.stringify({ userId: adjusting.id, delta: value, note: note.trim() || undefined }),
      });
      toast.success(`${adjusting.name}: ${value > 0 ? "+" : ""}${rm(value)} (${value} sen) applied`);
      setAdjusting(null);
      setDelta("");
      setNote("");
      await load(q);
      await loadHistory();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Adjustment failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Summary strip */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Total credit balance</p>
            <Coins className="h-4 w-4 text-bronze" />
          </div>
          <p className="mt-2 font-serif text-2xl font-semibold">{rm(totalSen)}</p>
          <p className="mt-1 text-xs text-muted-foreground">Across all accounts · balances are stored in sen (RM 0.01)</p>
        </div>
        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Accounts</p>
            <Users className="h-4 w-4 text-bronze" />
          </div>
          <p className="mt-2 font-serif text-2xl font-semibold">{userCount}</p>
          <p className="mt-1 text-xs text-muted-foreground">Adjust any balance below — every change is written to the audit ledger</p>
        </div>
      </div>

      <Tabs defaultValue="accounts">
        <div className="flex flex-wrap items-center gap-2">
          <TabsList aria-label="Credits sections">
            <TabsTrigger value="accounts">Accounts</TabsTrigger>
            <TabsTrigger value="ledger">Transaction ledger</TabsTrigger>
            <TabsTrigger value="orders">Payment orders</TabsTrigger>
          </TabsList>
          <Button variant="outline" size="sm" className="ml-auto h-9" disabled={loading} onClick={() => { load(q); loadHistory(); }}>
            <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} /> Refresh
          </Button>
        </div>

        {/* Accounts */}
        <TabsContent value="accounts" className="mt-3">
          <div className="flex items-center gap-2 pb-3">
            <div className="relative max-w-xs flex-1">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" className="pl-8" aria-label="Search credit accounts" />
            </div>
            <span className="text-xs text-muted-foreground">{users.length} shown</span>
          </div>
          {users.length === 0 ? (
            <EmptyState icon={Users} title="No accounts found" description="Try a different search term." />
          ) : (
            <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
              <Table className="min-w-[760px]">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-[26%]">Account</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Balance</TableHead>
                    <TableHead className="w-[120px] text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map((u) => (
                    <TableRow key={u.id}>
                      <TableCell>
                        <p className="max-w-[220px] truncate text-sm font-medium">{u.name}</p>
                        <p className="max-w-[220px] truncate text-xs text-muted-foreground">{u.email}</p>
                      </TableCell>
                      <TableCell><Badge variant="outline" className="font-mono text-[10px]">{u.role}</Badge></TableCell>
                      <TableCell>
                        <Badge variant="outline" className={u.status === "ACTIVE" ? "border-emerald-600/40 text-emerald-700" : "border-transparent bg-destructive text-white"}>
                          {labelize(u.status)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono text-sm">{rm(u.credits)}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8"
                          onClick={() => { setAdjusting(u); setDelta(""); setNote(""); }}
                        >
                          <Plus className="h-3.5 w-3.5" /> Adjust
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        {/* Ledger */}
        <TabsContent value="ledger" className="mt-3">
          <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
            <Table className="min-w-[820px]">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Account</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead className="text-right">Change</TableHead>
                  <TableHead className="text-right">Balance after</TableHead>
                  <TableHead>Note</TableHead>
                  <TableHead className="text-right">When</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tx.length === 0 && (
                  <TableRow><TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">No credit transactions yet</TableCell></TableRow>
                )}
                {tx.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell>
                      <p className="max-w-[180px] truncate text-sm font-medium">{t.user.name}</p>
                      <p className="max-w-[180px] truncate text-xs text-muted-foreground">{t.user.email}</p>
                    </TableCell>
                    <TableCell><Badge variant="outline" className={REASON_BADGE[t.reason] ?? ""}>{labelize(t.reason)}</Badge></TableCell>
                    <TableCell className={`text-right font-mono text-sm ${t.delta >= 0 ? "text-emerald-700" : "text-destructive"}`}>
                      {t.delta >= 0 ? "+" : ""}{t.delta} sen
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm">{rm(t.balanceAfter)}</TableCell>
                    <TableCell className="max-w-[220px] truncate text-xs text-muted-foreground" title={t.note ?? undefined}>{t.note ?? "—"}</TableCell>
                    <TableCell className="whitespace-nowrap text-right text-xs text-muted-foreground">{formatDateTime(t.createdAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        {/* Orders */}
        <TabsContent value="orders" className="mt-3">
          <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
            <Table className="min-w-[860px]">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Reference</TableHead>
                  <TableHead>Account</TableHead>
                  <TableHead>Gateway</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="text-right">Credits</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.length === 0 && (
                  <TableRow><TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground">No payment orders yet</TableCell></TableRow>
                )}
                {orders.map((o) => (
                  <TableRow key={o.id}>
                    <TableCell className="font-mono text-xs">{o.reference}</TableCell>
                    <TableCell>
                      <p className="max-w-[170px] truncate text-sm font-medium">{o.user.name}</p>
                      <p className="max-w-[170px] truncate text-xs text-muted-foreground">{o.user.email}</p>
                    </TableCell>
                    <TableCell><Badge variant="outline" className="font-mono text-[10px]">{o.gateway}</Badge></TableCell>
                    <TableCell className="text-right font-mono text-sm">{rm(o.amountSen)}</TableCell>
                    <TableCell className="text-right font-mono text-sm">{rm(o.creditsSen)}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={ORDER_STATUS_BADGE[o.status] ?? ""}>{labelize(o.status)}</Badge>
                      {o.failureNote && <p className="mt-0.5 max-w-[160px] truncate text-[10px] text-destructive" title={o.failureNote}>{o.failureNote}</p>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right text-xs text-muted-foreground">{formatDateTime(o.createdAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>

      {/* Adjust dialog */}
      <Dialog open={adjusting !== null} onOpenChange={(o) => { if (!o) setAdjusting(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif">Adjust credits: {adjusting?.name}</DialogTitle>
            <DialogDescription>
              Amount is in sen (RM 0.01). Use a negative number to claw back credits. The change is applied immediately and recorded in the ledger with your name.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
              <span className="text-muted-foreground">Current balance: </span>
              <span className="font-mono font-semibold">{adjusting ? rm(adjusting.credits) : ""}</span>
              <span className="text-muted-foreground"> ({adjusting?.credits ?? 0} sen)</span>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="cr-delta">Amount (sen) *</Label>
              <Input
                id="cr-delta"
                type="number"
                step={100}
                value={delta}
                onChange={(e) => setDelta(e.target.value)}
                placeholder="e.g. 1000 for RM 10.00, -500 to deduct RM 5.00"
                className="font-mono"
              />
              <p className="text-xs text-muted-foreground">1000 sen = RM 10.00 · -500 sen = deduct RM 5.00</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="cr-note">Note</Label>
              <Textarea id="cr-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why is this adjustment being made?" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdjusting(null)} disabled={saving}>Cancel</Button>
            <Button onClick={saveAdjust} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Apply adjustment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
