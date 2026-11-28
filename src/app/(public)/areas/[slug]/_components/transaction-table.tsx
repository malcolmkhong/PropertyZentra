import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatRM, formatSqft, labelize } from "@/lib/format";

export type TransactionRow = {
  id: string;
  date: Date;
  price: number;
  psf: number;
  size: number;
  propertyType: string;
  isSample: boolean;
};

/**
 * Read-only NAPIC-style transaction records table (server component).
 */
export function TransactionTable({ rows }: { rows: TransactionRow[] }) {
  return (
    <div className="overflow-hidden rounded-lg border bg-card shadow-sm">
      <div className="overflow-x-auto scrollbar-thin">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Type</TableHead>
              <TableHead className="text-right">Size</TableHead>
              <TableHead className="text-right">PSF</TableHead>
              <TableHead className="text-right">Price</TableHead>
              <TableHead className="w-20 text-right">
                <span className="sr-only">Data quality</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((t) => (
              <TableRow key={t.id}>
                <TableCell className="whitespace-nowrap text-sm">{formatDate(t.date)}</TableCell>
                <TableCell className="text-sm">{labelize(t.propertyType)}</TableCell>
                <TableCell className="whitespace-nowrap text-right text-sm">{formatSqft(t.size)}</TableCell>
                <TableCell className="whitespace-nowrap text-right text-sm">{formatRM(t.psf)}</TableCell>
                <TableCell className="whitespace-nowrap text-right text-sm font-medium">{formatRM(t.price)}</TableCell>
                <TableCell className="text-right">
                  {t.isSample ? (
                    <Badge variant="outline" className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Sample
                    </Badge>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
