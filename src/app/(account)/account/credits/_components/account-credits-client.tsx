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
import { apiJson, errorMessage } from "@/lib/core/api-client";
import { formatDateTime, formatSen, labelize } from "@/lib/core/format";
import { CREDIT_REASON_BADGE } from "@/lib/core/status-badges";
import { cn } from "@/lib/core/utils";

type TransactionRow = { id: string; delta: number; balanceAfter: number; reason: string; note: string | null; createdAt: string };

type CreditPackage = { creditsSen: number; priceSen: number };

type AccountData = {
  enabled: boolean;
  exempt: boolean;
  balanceSen: number;
  transactions: TransactionRow[];
  /** Packages from the `creditsPackagesSen` setting (the server prices orders from the same list). */
  packages?: CreditPackage[];
};

/** Shown until the account data has loaded packages — the default `creditsPackagesSen` value. */
const DEFAULT_PACKAGES: CreditPackage[] = [
  { creditsSen: 500, priceSen: 500 },
  { creditsSen: 2000, priceSen: 2000 },
  { creditsSen: 5000, priceSen: 4500 },
  { creditsSen: 10000, priceSen: 8500 },
];

/** Package names by position (smallest first); extra packages are numbered. */
const PACKAGE_NAMES = ["Starter", "Basic", "Standard", "Pro"];

/** Card text of a package: name by position, credit amount and the discount when the price is lower. */
function describePackage(creditPackage: CreditPackage, index: number) {
  const discountPercent = Math.round(((creditPackage.creditsSen - creditPackage.priceSen) / creditPackage.creditsSen) * 100);
  return {
    ...creditPackage,
    label: PACKAGE_NAMES[index] ?? `Package ${index + 1}`,
    note: `${formatSen(creditPackage.creditsSen)} credits${discountPercent > 0 ? ` — ${discountPercent}% bonus` : ""}`,
  };
}

export function AccountCreditsClient() {
  const searchParams = useSearchParams();
  const [data, setData] = useState<AccountData | null>(null);
  const [loading, setLoading] = useState(true);
  /** "creditsSen:gateway" of the checkout being started, null when idle. */
  const [buying, setBuying] = useState<string | null>(null);
  const loadedOnce = useRef(false);

  const load = useCallback(async () => {
    try {
      setData(await apiJson<AccountData>("/api/account/credits"));
    } catch (error) {
      toast.error(errorMessage(error, "Failed to load credits"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!loadedOnce.current) {
      loadedOnce.current = true;
      load();
      const paid = searchParams.get("paid");
      const cancelled = searchParams.get("cancelled");
      const returned = searchParams.get("returned");
      if (paid) toast.success("Payment confirmed — credits will be added automatically", { description: "If you do not see them yet, refresh in a moment." });
      else if (cancelled) toast.info("Checkout cancelled", { description: "No charge was made. You can start a new top-up any time." });
      else if (returned) toast.info("Returned from the payment gateway", { description: "The gateway is confirming your payment; credits appear once confirmed." });
    }
  }, [load, searchParams]);

  async function buy(creditsSen: number, gateway: "STRIPE" | "IPAY88") {
    setBuying(`${creditsSen}:${gateway}`);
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
        for (const [name, value] of Object.entries(checkout.params)) {
          const input = document.createElement("input");
          input.type = "hidden";
          input.name = name;
          input.value = value;
          form.appendChild(input);
        }
        document.body.appendChild(form);
        form.submit();
        return;
      }
      throw new Error("Checkout did not return a redirect");
    } catch (error) {
      toast.error(errorMessage(error, "Checkout failed"));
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
  // an empty list means the admin configured no packages (Settings says buyers then see none)
  const packages = (data?.packages ?? DEFAULT_PACKAGES)
    .slice()
    .sort((first, second) => first.creditsSen - second.creditsSen)
    .map(describePackage);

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
              <p className="font-serif text-3xl font-semibold">{formatSen(balance)}</p>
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
        {packages.length === 0 && (
          <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">No top-up packages are available right now.</p>
        )}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {packages.map((creditPackage) => (
            <Card key={creditPackage.creditsSen} className={cn("rounded-lg shadow-sm", creditPackage.creditsSen >= 5000 && "border-bronze-200")}>
              <CardContent className="flex flex-col gap-3 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold">{creditPackage.label}</p>
                  {creditPackage.creditsSen >= 5000 && <Badge variant="outline" className="border-bronze-100 bg-bronze-50 text-bronze-dark">Best value</Badge>}
                </div>
                <p className="font-serif text-2xl font-semibold">{formatSen(creditPackage.priceSen)}</p>
                <p className="text-xs text-muted-foreground">{creditPackage.note}</p>
                <div className="mt-auto grid grid-cols-2 gap-2">
                  <Button
                    size="sm"
                    className="h-9 bg-bronze text-white hover:bg-bronze-dark"
                    disabled={!data?.enabled || buying !== null}
                    onClick={() => buy(creditPackage.creditsSen, "STRIPE")}
                  >
                    {buying === `${creditPackage.creditsSen}:STRIPE` ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />} Card
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-9"
                    disabled={!data?.enabled || buying !== null}
                    onClick={() => buy(creditPackage.creditsSen, "IPAY88")}
                  >
                    {buying === `${creditPackage.creditsSen}:IPAY88` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Landmark className="h-4 w-4" />} iPay88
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
              {(data?.transactions ?? []).map((transaction) => (
                <TableRow key={transaction.id}>
                  <TableCell><Badge variant="outline" className={CREDIT_REASON_BADGE[transaction.reason] ?? ""}>{labelize(transaction.reason)}</Badge></TableCell>
                  <TableCell className={cn("text-right font-mono text-sm", transaction.delta >= 0 ? "text-emerald-700" : "text-destructive")}>
                    {transaction.delta >= 0 ? "+" : ""}{transaction.delta} sen
                  </TableCell>
                  <TableCell className="text-right font-mono text-sm">{formatSen(transaction.balanceAfter)}</TableCell>
                  <TableCell className="max-w-[220px] truncate text-xs text-muted-foreground" title={transaction.note ?? undefined}>{transaction.note ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-right text-xs text-muted-foreground">{formatDateTime(transaction.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}
