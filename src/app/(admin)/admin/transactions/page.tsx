import type { Metadata } from "next";
import { db } from "@/lib/db";
import { TransactionsManager } from "./_components/transactions-manager";
import type { AreaOption, TransactionListItem } from "./_components/transactions-manager";

export const metadata: Metadata = {
  title: "Transactions",
  description: "Record and manage subsale transaction data used for price analytics.",
};

export default async function AdminTransactionsPage() {
  const pageSize = 20;

  const [rows, total, areas] = await Promise.all([
    db.transaction.findMany({
      orderBy: { date: "desc" },
      take: pageSize,
      include: {
        area: { select: { name: true, slug: true } },
        project: { select: { name: true } },
      },
    }),
    db.transaction.count(),
    db.area.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, state: true } }),
  ]);

  const items: TransactionListItem[] = rows.map((r) => ({
    id: r.id,
    date: r.date.toISOString(),
    price: r.price,
    psf: r.psf,
    size: r.size,
    propertyType: r.propertyType,
    tenure: r.tenure,
    bedrooms: r.bedrooms,
    address: r.address,
    projectName: r.projectName,
    areaId: r.areaId,
    areaName: r.area?.name ?? null,
    state: r.state,
    source: r.source,
    isSample: r.isSample,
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
        areas={areas as AreaOption[]}
      />
    </div>
  );
}
