import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { TransactionsManager } from "./_components/transactions-manager";
import type { TransactionListItem } from "./_components/transactions-manager";
import { PAGE_SIZE } from "./_components/transactions-manager/transactions-types";

export const metadata: Metadata = {
  title: "Transactions",
  description: "Record and manage subsale transaction data used for price analytics.",
};

export default async function AdminTransactionsPage() {
  const [rows, total, areas] = await Promise.all([
    db.transaction.findMany({
      orderBy: { date: "desc" },
      take: PAGE_SIZE,
      include: { area: { select: { name: true } } },
    }),
    db.transaction.count(),
    db.area.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, state: true } }),
  ]);

  const items: TransactionListItem[] = rows.map((transaction) => ({
    id: transaction.id,
    date: transaction.date.toISOString(),
    price: transaction.price,
    psf: transaction.psf,
    size: transaction.size,
    propertyType: transaction.propertyType,
    tenure: transaction.tenure,
    bedrooms: transaction.bedrooms,
    address: transaction.address,
    projectName: transaction.projectName,
    areaId: transaction.areaId,
    areaName: transaction.area?.name ?? null,
    state: transaction.state,
    source: transaction.source,
    isSample: transaction.isSample,
  }));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Transactions</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Record subsale transactions that power price analytics. Seeded rows are labelled as sample data.
        </p>
      </div>
      <TransactionsManager
        initialItems={items}
        initialTotal={total}
        areas={areas}
      />
    </div>
  );
}
