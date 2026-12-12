"use client";

/** API keys manager — "Subscriptions" card with the subscriptions table and the Grant / Extend button. */
import { CalendarPlus, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate } from "@/lib/core/format";
import type { SubscriptionRow } from "./api-keys-types";

export function SubscriptionsCard({
  subscriptions,
  loading,
  pendingSubscriptionId,
  onGrant,
  onCancelSubscription,
}: {
  subscriptions: SubscriptionRow[];
  loading: boolean;
  pendingSubscriptionId: string | null;
  onGrant: () => void;
  onCancelSubscription: (subscription: SubscriptionRow) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Subscriptions</CardTitle>
        <CardDescription>
          Paid plans that unlock machine access for USER and AGENT accounts. Cancelling keeps
          the record but ends API access immediately.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            {subscriptions.length} {subscriptions.length === 1 ? "subscription" : "subscriptions"}
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
          </p>
          <Button variant="outline" onClick={onGrant}>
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
                {subscriptions.map((subscription) => {
                  const expired = new Date(subscription.expiresAt).getTime() < Date.now();
                  return (
                    <TableRow key={subscription.id}>
                      <TableCell>
                        <p className="text-sm font-medium">{subscription.owner.name}</p>
                        <p className="text-xs text-muted-foreground">{subscription.owner.email}</p>
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">{subscription.plan}</Badge>
                      </TableCell>
                      <TableCell>
                        {subscription.status === "ACTIVE" ? (
                          <Badge>Active</Badge>
                        ) : (
                          <Badge variant="outline">Cancelled</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-sm">
                        {formatDate(subscription.expiresAt)}
                        {subscription.status === "ACTIVE" && expired && (
                          <span className="ml-1 text-xs text-muted-foreground">(expired)</span>
                        )}
                      </TableCell>
                      <TableCell
                        className="max-w-[200px] truncate text-xs text-muted-foreground"
                        title={subscription.note ?? undefined}
                      >
                        {subscription.note ?? "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        {subscription.status === "ACTIVE" ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-destructive hover:text-destructive"
                            disabled={pendingSubscriptionId === subscription.id}
                            onClick={() => onCancelSubscription(subscription)}
                          >
                            {pendingSubscriptionId === subscription.id && (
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
  );
}
