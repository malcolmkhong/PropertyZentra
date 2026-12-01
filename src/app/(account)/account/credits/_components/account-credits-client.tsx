"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Coins, CreditCard, Loader2, Landmark, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime, labelize } from "@/lib/format";
import { cn } from "@/lib/utils";

type TxRow = { id: string; delta: number; balanceAfter: number; reason: string; note: string | null; createdAt: string };

type AccountData = {
  enabled: boolean;
  exempt: boolean;
  balanceSen: number;
  transactions: TxRow[];
};

const REASON_BADGE: Record<string, string> = {
  CHAT_USAGE: "border-transparent bg-muted text-muted-foreground",
  ADMIN_ADJUST: "border-bronze-100 bg-bronze-50 text-bronze-dark",
  PURCHASE: "border-transparent bg-emerald-700 text-white",
  WELCOME_GRANT: "border-transparent bg-charcoal text-white",
  REFUND: "border-transparent bg-destructive text-white",
};

/** Preset top-up packages (sen). Admin-configurable via creditsPackagesSen. */
const PACKAGES = [
  { creditsSen: 500, priceSen: 500, label: "Starter", note: "RM 5.00 credits" },
  { creditsSen: 2000, priceSen: 2000, label: "Basic", note: "RM 20.00 credits" },
  { creditsSen: 5000, priceSen: 4500, label: "Standard", note: "RM 50.00 credits — 10% bonus" },
  { creditsSen: 10000, priceSen: 8500, label: "Pro", note: "RM 100.00 credits — 15% bonus" },
];

function rm(sen: number): string {
  return `RM ${(sen / 100).toFixed(2)}`;
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export function AccountCreditsClient() {
  const search = useSearchParams();
  const [data, setData] = useState<AccountData | null>(null);
  const [loading, setLoading] = useState(true);
  const [buying, setBuying] = useState<string | null>(null);
  const loadedOnce = useRef(false);

  const load = useCallback(async () => {
    try {
      const d = await apiJson<AccountData>("/api/account/credits");
      setData(d);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load credits");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!loadedOnce.current) {
      loadedOnce.current = true;
      load();
      const paid = search.get("paid");
      const cancelled = search.get("cancelled");
      const returned = search.get("returned");
      if (paid) toast.success("Payment confirmed — credits will be added automatically", { description: "If you do not see them yet, refresh in a moment." });
      else if (cancelled) toast.info("Checkout cancelled", { description: "No charge was made. You can start a new top-up any time." });
      else if (returned) toast.info("Returned from the payment gateway", { description: "The gateway is confirming your payment; credits appear once confirmed." });
    }
  }, [load, search]);

  async function buy(creditsSen: number, gateway: "STRIPE" | "IPAY88") {
    const key = `${creditsSen}:${gateway}`;
    setBuying(key);
    try {
      const { order } = await apiJson<{ order: { id: string } }>("/api/account/credits", {
        method: "POST",
        body: JSON.stringify({ creditsSen, gateway }),
      });
      const checkout = await apiJson<{ type: string; url?: string; gatewayUrl?: string; params?: Record<string, string> }>(
        "/api/account/credits/checkout",
        { method: "POST", body: JSON.stringify({ orderId: order.id }) }
      );
      if (checkout.type === "STRIPE" && checkout.url) {
        window.location.href = checkout.url;
        return;
      }
      if (checkout.type === "IPAY88" && checkout.gatewayUrl && checkout.params) {
        const form = document.createElement("form");
        form.method = "POST";
        form.action = checkout.gatewayUrl;
        for (const [k, v] of Object.entries(checkout.params)) {
          const input = document.createElement("input");
          input.type = "hidden";
          input.name = k;
          input.value = v;
          form.appendChild(input);
        }
        document.body.appendChild(form);
        form.submit();
        return;
      }
      throw new Error("Checkout did not return a redirect");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Checkout failed");
      setBuying(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-lg border border-dashed py-16 text-sm text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading credits...
      </div>
    );
  }

  const balance = data?.balanceSen ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <Card className="rounded-lg shadow-sm">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-6">
          <div className="flex items-center gap-4">
            <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-bronze-50">
              <Coins className="h-6 w-6 text-bronze-dark" />
            </span>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">AI credit balance</p>
              <p className="font-serif text-3xl font-semibold">{rm(balance)}</p>
              <p className="text-xs text-muted-foreground">{balance} sen · credits pay for AI assistant usage</p>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1.5 text-right">
            {data?.exempt ? (
              <Badge variant="outline" className="border-transparent bg-charcoal text-white">Exempt role — usage not deducted</Badge>
            ) : (
              <Badge variant="outline" className="border-bronze-100 bg-bronze-50 text-bronze-dark">Credits active</Badge>
            )}
            <p className="text-xs text-muted-foreground">Admins can also allocate credits directly</p>
          </div>
        </CardContent>
      </Card>

      {!data?.enabled && (
        <Alert>
          <Info className="h-4 w-4" />
          <AlertDescription className="text-sm">
            The credit system is currently disabled by an administrator — AI assistant usage is free while it remains off.
          </AlertDescription>
        </Alert>
      )}

      <section aria-label="Top-up packages">
        <h3 className="mb-1 font-serif text-base font-semibold">Top up credits</h3>
        <p className="mb-3 text-sm text-muted-foreground">
          Choose a package, then pay with your preferred gateway. Credits are added automatically once the gateway confirms your payment.
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {PACKAGES.map((p) => (
            <Card key={p.creditsSen} className={cn("rounded-lg shadow-sm", p.creditsSen >= 5000 && "border-bronze-200")}>
              <CardContent className="flex flex-col gap-3 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold">{p.label}</p>
                  {p.creditsSen >= 5000 && <Badge variant="outline" className="border-bronze-100 bg-bronze-50 text-bronze-dark">Best value</Badge>}
                </div>
                <p className="font-serif text-2xl font-semibold">{rm(p.priceSen)}</p>
                <p className="text-xs text-muted-foreground">{p.note}</p>
                <div className="mt-auto grid grid-cols-2 gap-2">
                  <Button
                    size="sm"
                    className="h-9 bg-bronze text-white hover:bg-bronze-dark"
                    disabled={!data?.enabled || buying !== null}
                    onClick={() => buy(p.creditsSen, "STRIPE")}
                  >
                    {buying === `${p.creditsSen}:STRIPE` ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />} Card
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-9"
                    disabled={!data?.enabled || buying !== null}
                    onClick={() => buy(p.creditsSen, "IPAY88")}
                  >
                    {buying === `${p.creditsSen}:IPAY88` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Landmark className="h-4 w-4" />} iPay88
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Info className="h-3.5 w-3.5" />
          Card pays via Stripe Checkout (international cards supported). iPay88 supports Malaysian online banking, e-wallets and cards.
        </p>
      </section>

      <section aria-label="Credit history">
        <h3 className="mb-3 font-serif text-base font-semibold">Credit history</h3>
        <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
          <Table className="min-w-[640px]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Reason</TableHead>
                <TableHead className="text-right">Change</TableHead>
                <TableHead className="text-right">Balance after</TableHead>
                <TableHead>Note</TableHead>
                <TableHead className="text-right">When</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data?.transactions ?? []).length === 0 && (
                <TableRow><TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">No credit activity yet</TableCell></TableRow>
              )}
              {(data?.transactions ?? []).map((t) => (
                <TableRow key={t.id}>
                  <TableCell><Badge variant="outline" className={REASON_BADGE[t.reason] ?? ""}>{labelize(t.reason)}</Badge></TableCell>
                  <TableCell className={cn("text-right font-mono text-sm", t.delta >= 0 ? "text-emerald-700" : "text-destructive")}>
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
      </section>
    </div>
  );
}
