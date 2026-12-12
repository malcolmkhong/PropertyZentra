import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { CreditsManager } from "./_components/credits-manager";

export const metadata: Metadata = {
  title: "Credits & Billing",
  description: "Allocate credit balances, review the ledger and payment orders.",
};
export const dynamic = "force-dynamic";

export default async function AdminCreditsPage() {
  const [users, totals, ledgerEntries, orders] = await Promise.all([
    db.user.findMany({
      select: { id: true, name: true, email: true, role: true, status: true, credits: true, createdAt: true },
      orderBy: { credits: "desc" },
      take: 200,
    }),
    db.user.aggregate({ _sum: { credits: true }, _count: { _all: true } }),
    db.creditTransaction.findMany({
      orderBy: { createdAt: "desc" },
      take: 60,
      select: {
        id: true, userId: true, delta: true, balanceAfter: true, reason: true,
        note: true, orderId: true, createdAt: true,
        user: { select: { name: true, email: true, role: true } },
      },
    }),
    db.paymentOrder.findMany({
      orderBy: { createdAt: "desc" },
      take: 60,
      select: {
        id: true, gateway: true, reference: true, amountSen: true, creditsSen: true,
        status: true, providerRef: true, failureNote: true, createdAt: true, paidAt: true,
        user: { select: { name: true, email: true, role: true } },
      },
    }),
  ]);

  return (
    <CreditsManager
      initialUsers={users.map((user) => ({ ...user, createdAt: user.createdAt.toISOString() }))}
      totalBalanceSen={totals._sum.credits ?? 0}
      userCount={totals._count._all}
      initialLedgerEntries={ledgerEntries.map((entry) => ({ ...entry, createdAt: entry.createdAt.toISOString() }))}
      initialOrders={orders.map((order) => ({
        ...order,
        createdAt: order.createdAt.toISOString(),
        paidAt: order.paidAt ? order.paidAt.toISOString() : null,
      }))}
    />
  );
}
