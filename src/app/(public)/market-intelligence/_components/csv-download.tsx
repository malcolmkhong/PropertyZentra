"use client";

import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export type CsvRow = {
  date: string;
  area: string;
  type: string;
  size: number;
  psf: number;
  price: number;
  source: string;
};

function csvEscape(value: string | number): string {
  const s = String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/**
 * Builds a real CSV from the rows passed in via props and triggers a browser
 * download of "rumahiq-market-report.csv".
 */
export default function CsvDownloadButton({ rows }: { rows: CsvRow[] }) {
  function download() {
    if (!rows.length) {
      toast.error("No transaction records available to export.");
      return;
    }
    const header = ["Date", "Area", "Property type", "Size (sqft)", "PSF (RM)", "Price (RM)", "Record source"];
    const lines = [header.join(",")];
    for (const r of rows) {
      lines.push(
        [
          csvEscape(r.date),
          csvEscape(r.area),
          csvEscape(r.type),
          csvEscape(r.size),
          csvEscape(r.psf),
          csvEscape(r.price),
          csvEscape(r.source),
        ].join(","),
      );
    }
    const csv = `\ufeff${lines.join("\r\n")}`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "rumahiq-market-report.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success(`Exported ${rows.length} transaction records to rumahiq-market-report.csv`);
  }

  return (
    <Button variant="outline" size="sm" onClick={download} className="min-h-11 sm:min-h-9">
      <Download className="h-4 w-4" />
      Download CSV report
    </Button>
  );
}
