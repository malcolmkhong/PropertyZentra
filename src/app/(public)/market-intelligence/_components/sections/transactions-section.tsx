/** Market intelligence page: recent transaction records table section with CSV download action. */
import { ScrollText } from "lucide-react";
import { Section } from "@/components/layout/section";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  PROPERTY_TYPE_LABELS,
  formatDate,
  formatPsfShort,
  formatRM,
  formatSqft,
  labelize,
  malaysiaIsoDate,
} from "@/lib/core/format";
import CsvDownloadButton, { type CsvRow } from "../csv-download";
import type { MarketData } from "./market-types";

export async function TransactionsSection({ data }: { data: Promise<MarketData> }) {
  const marketData = await data;
  if (!marketData.transactions.length) {
    return (
      <Section id="recent-transactions" title="Recent transaction records">
        <EmptyState
          icon={ScrollText}
          title="No transaction records yet"
          description="Recent subsale transaction records will appear here once the pipeline has ingested them."
        />
      </Section>
    );
  }

  const csvRows: CsvRow[] = marketData.transactions.map((t) => ({
    date: malaysiaIsoDate(t.date),
    area: t.areaName ?? "-",
    type: PROPERTY_TYPE_LABELS[t.propertyType] ?? labelize(t.propertyType),
    size: t.size,
    psf: t.psf,
    price: t.price,
    source: t.isSample ? "NAPIC (sample)" : t.source,
  }));

  return (
    <Section
      id="recent-transactions"
      title="Recent transaction records"
      description="The 15 most recent subsale transaction records in the database."
      action={<CsvDownloadButton rows={csvRows} />}
    >
      <div className="max-h-96 overflow-x-auto rounded-lg border bg-card shadow-sm">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-muted">
            <TableRow className="hover:bg-muted">
              <TableHead>Date</TableHead>
              <TableHead>Area</TableHead>
              <TableHead>Type</TableHead>
              <TableHead className="text-right">Size</TableHead>
              <TableHead className="text-right">PSF</TableHead>
              <TableHead className="text-right">Price</TableHead>
              <TableHead>Record</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {marketData.transactions.map((t) => (
              <TableRow key={t.id}>
                <TableCell className="whitespace-nowrap">{formatDate(t.date)}</TableCell>
                <TableCell>{t.areaName ?? "—"}</TableCell>
                <TableCell>{PROPERTY_TYPE_LABELS[t.propertyType] ?? labelize(t.propertyType)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatSqft(t.size)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatPsfShort(t.psf)}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">{formatRM(t.price)}</TableCell>
                <TableCell>
                  {t.isSample ? (
                    <Badge variant="outline" className="text-xs">
                      Sample
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-xs">
                      {t.source}
                    </Badge>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Section>
  );
}
