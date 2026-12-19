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
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { formatDateTime, formatSen, labelize } from "@/lib/core/format";
import { CREDIT_REASON_BADGE } from "@/lib/core/status-badges";

export type CreditUserRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  credits: number; // sen
  createdAt: string;
};

export type CreditLedgerRow = {
  id: string;
  delta: number;
  balanceAfter: number;
  reason: string;
  note: string | null;
  orderId: string | null;
  createdAt: string;
  user: { name: string; email: string; role: string };
};

export type PaymentOrderRow = {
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

const ORDER_STATUS_BADGE: Record<string, string> = {
  PENDING: "border-bronze-100 bg-bronze-50 text-bronze-dark",
  PAID: "border-transparent bg-emerald-700 text-white",
  FAILED: "border-transparent bg-destructive text-white",
  CANCELLED: "border-transparent bg-muted text-muted-foreground",
  EXPIRED: "border-transparent bg-muted text-muted-foreground",
  REFUNDED: "border-transparent bg-amber-600 text-white",
};

export function CreditsManager({
  initialUsers,
  totalBalanceSen,
  userCount,
  initialLedgerEntries,
  initialOrders,
}: {
  initialUsers: CreditUserRow[];
  totalBalanceSen: number;
  userCount: number;
  initialLedgerEntries: CreditLedgerRow[];
  initialOrders: PaymentOrderRow[];
}) {
  const [users, setUsers] = useState(initialUsers);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [totalSen, setTotalSen] = useState(totalBalanceSen);
  const [ledgerEntries, setLedgerEntries] = useState(initialLedgerEntries);
  const [orders, setOrders] = useState(initialOrders);
  const [adjustingAccount, setAdjustingAccount] = useState<CreditUserRow | null>(null);
  const [delta, setDelta] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [orderBusy, setOrderBusy] = useState<string | null>(null);
  const skipInitialSearch = useRef(true);

  const loadAccounts = useCallback(async (query: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      const data = await apiJson<{ users: CreditUserRow[]; totalBalanceSen: number; userCount: number }>(`/api/admin/credits?${params.toString()}`);
      setUsers(data.users);
      // A search returns only matching accounts; the summary card always shows the platform-wide total.
      if (!query.trim()) setTotalSen(data.totalBalanceSen);
    } catch (e) {
      toast.error(errorMessage(e, "Failed to load accounts"));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    try {
      const data = await apiJson<{ transactions: CreditLedgerRow[]; orders: PaymentOrderRow[] }>("/api/admin/credits/history");
      setLedgerEntries(data.transactions);
      setOrders(data.orders);
    } catch (e) {
      toast.error(errorMessage(e, "Failed to load history"));
    }
  }, []);

  useEffect(() => {
    if (skipInitialSearch.current) { skipInitialSearch.current = false; return; }
    void loadAccounts(debouncedSearch);
  }, [debouncedSearch, loadAccounts]);

  async function orderAction(order: PaymentOrderRow, action: "mark_paid" | "mark_failed" | "refund") {
    if (action === "refund" && !window.confirm(`Refund ${formatSen(order.creditsSen)} credits to ${order.user.name}? This reverses the purchase.`)) return;
    setOrderBusy(order.id);
    try {
      await apiJson(`/api/admin/credits/orders/${order.id}`, { method: "PATCH", body: JSON.stringify({ action }) }, "Order action failed");
      toast.success(`Order ${order.reference}: ${labelize(action)}`);
      await loadHistory();
      await loadAccounts(search);
    } catch (e) {
      toast.error(errorMessage(e, "Order action failed"));
    } finally {
      setOrderBusy(null);
    }
  }

  async function applyAdjustment() {
    if (!adjustingAccount) return;
    const deltaSen = Number(delta);
    if (!Number.isInteger(deltaSen) || deltaSen === 0) { toast.error("Enter a non-zero integer amount in sen (e.g. 1000 = RM 10.00)"); return; }
    setSaving(true);
    try {
      const result = await apiJson<{ balanceSen: number }>("/api/admin/credits", {
        method: "POST",
        body: JSON.stringify({ userId: adjustingAccount.id, delta: deltaSen, note: note.trim() || undefined }),
      });
      setTotalSen((total) => total + result.balanceSen - adjustingAccount.credits);
      toast.success(`${adjustingAccount.name}: ${deltaSen > 0 ? "+" : ""}${formatSen(deltaSen)} (${deltaSen} sen) applied`);
      setAdjustingAccount(null);
      setDelta("");
      setNote("");
      await loadAccounts(search);
      await loadHistory();
    } catch (e) {
      toast.error(errorMessage(e, "Adjustment failed"));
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
          <p className="mt-2 font-serif text-2xl font-semibold">{formatSen(totalSen)}</p>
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
          <Button variant="outline" size="sm" className="ml-auto h-9" disabled={loading} onClick={() => { loadAccounts(search); loadHistory(); }}>
            <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} /> Refresh
          </Button>
        </div>

        {/* Accounts */}
        <TabsContent value="accounts" className="mt-3">
          <div className="flex items-center gap-2 pb-3">
            <div className="relative max-w-xs flex-1">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or email" className="pl-8" aria-label="Search credit accounts" />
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
                  {users.map((account) => (
                    <TableRow key={account.id}>
                      <TableCell>
                        <p className="max-w-[220px] truncate text-sm font-medium">{account.name}</p>
                        <p className="max-w-[220px] truncate text-xs text-muted-foreground">{account.email}</p>
                      </TableCell>
                      <TableCell><Badge variant="outline" className="font-mono text-[10px]">{account.role}</Badge></TableCell>
                      <TableCell>
                        <Badge variant="outline" className={account.status === "ACTIVE" ? "border-emerald-600/40 text-emerald-700" : "border-transparent bg-destructive text-white"}>
                          {labelize(account.status)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono text-sm">{formatSen(account.credits)}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8"
                          onClick={() => { setAdjustingAccount(account); setDelta(""); setNote(""); }}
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
                {ledgerEntries.length === 0 && (
                  <TableRow><TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">No credit transactions yet</TableCell></TableRow>
                )}
                {ledgerEntries.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell>
                      <p className="max-w-[180px] truncate text-sm font-medium">{entry.user.name}</p>
                      <p className="max-w-[180px] truncate text-xs text-muted-foreground">{entry.user.email}</p>
                    </TableCell>
                    <TableCell><Badge variant="outline" className={CREDIT_REASON_BADGE[entry.reason] ?? ""}>{labelize(entry.reason)}</Badge></TableCell>
                    <TableCell className={`text-right font-mono text-sm ${entry.delta >= 0 ? "text-emerald-700" : "text-destructive"}`}>
                      {entry.delta >= 0 ? "+" : ""}{entry.delta} sen
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm">{formatSen(entry.balanceAfter)}</TableCell>
                    <TableCell className="max-w-[220px] truncate text-xs text-muted-foreground" title={entry.note ?? undefined}>{entry.note ?? "—"}</TableCell>
                    <TableCell className="whitespace-nowrap text-right text-xs text-muted-foreground">{formatDateTime(entry.createdAt)}</TableCell>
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
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.length === 0 && (
                  <TableRow><TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">No payment orders yet</TableCell></TableRow>
                )}
                {orders.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell className="font-mono text-xs">{order.reference}</TableCell>
                    <TableCell>
                      <p className="max-w-[170px] truncate text-sm font-medium">{order.user.name}</p>
                      <p className="max-w-[170px] truncate text-xs text-muted-foreground">{order.user.email}</p>
                    </TableCell>
                    <TableCell><Badge variant="outline" className="font-mono text-[10px]">{order.gateway}</Badge></TableCell>
                    <TableCell className="text-right font-mono text-sm">{formatSen(order.amountSen)}</TableCell>
                    <TableCell className="text-right font-mono text-sm">{formatSen(order.creditsSen)}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={ORDER_STATUS_BADGE[order.status] ?? ""}>{labelize(order.status)}</Badge>
                      {order.failureNote && <p className="mt-0.5 max-w-[160px] truncate text-[10px] text-destructive" title={order.failureNote}>{order.failureNote}</p>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right text-xs text-muted-foreground">{formatDateTime(order.createdAt)}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        {order.status === "PENDING" && (
                          <>
                            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={orderBusy === order.id} onClick={() => void orderAction(order, "mark_paid")}>Mark paid</Button>
                            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={orderBusy === order.id} onClick={() => void orderAction(order, "mark_failed")}>Mark failed</Button>
                          </>
                        )}
                        {order.status === "FAILED" && (
                          <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={orderBusy === order.id} onClick={() => void orderAction(order, "mark_paid")}>Mark paid</Button>
                        )}
                        {order.status === "PAID" && (
                          <Button size="sm" variant="outline" className="h-7 px-2 text-xs text-destructive" disabled={orderBusy === order.id} onClick={() => void orderAction(order, "refund")}>Refund</Button>
                        )}
                        {orderBusy === order.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>

      {/* Adjust dialog */}
      <Dialog open={adjustingAccount !== null} onOpenChange={(open) => { if (!open) setAdjustingAccount(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-serif">Adjust credits: {adjustingAccount?.name}</DialogTitle>
            <DialogDescription>
              Amount is in sen (RM 0.01). Use a negative number to claw back credits. The change is applied immediately and recorded in the ledger with your name.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
              <span className="text-muted-foreground">Current balance: </span>
              <span className="font-mono font-semibold">{adjustingAccount ? formatSen(adjustingAccount.credits) : ""}</span>
              <span className="text-muted-foreground"> ({adjustingAccount?.credits ?? 0} sen)</span>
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
            <Button variant="outline" onClick={() => setAdjustingAccount(null)} disabled={saving}>Cancel</Button>
            <Button onClick={applyAdjustment} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Apply adjustment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
