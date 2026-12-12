import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatRM, formatSqft, labelize } from "@/lib/core/format";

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
 * Read-only NAPIC-style transaction records table (server component), used on the
 * area and project detail pages. Accepts Prisma `Transaction` rows directly.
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
            {rows.map((transaction) => (
              <TableRow key={transaction.id}>
                <TableCell className="whitespace-nowrap text-sm">{formatDate(transaction.date)}</TableCell>
                <TableCell className="text-sm">{labelize(transaction.propertyType)}</TableCell>
                <TableCell className="whitespace-nowrap text-right text-sm">{formatSqft(transaction.size)}</TableCell>
                <TableCell className="whitespace-nowrap text-right text-sm">{formatRM(transaction.psf)}</TableCell>
                <TableCell className="whitespace-nowrap text-right text-sm font-medium">{formatRM(transaction.price)}</TableCell>
                <TableCell className="text-right">
                  {transaction.isSample ? (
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
