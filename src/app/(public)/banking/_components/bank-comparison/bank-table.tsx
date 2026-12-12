"use client";

/** Bank comparison: sortable products table with compare checkboxes, eligibility dialog and expandable details rows. */
import { Fragment } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Info,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/core/utils";
import { BankProductDetails } from "./bank-product-details";
import { MAX_COMPARE, rateLabel, type ProductView, type SortKey } from "./bank-types";

/** Columns shown only from xl up; below xl their values appear in the expandable details row instead. */
const WIDE_ONLY = "hidden xl:table-cell";

/** Sortable column header button. */
function SortHead({
  label,
  sortKey,
  current,
  dir,
  onToggle,
  align = "left",
}: {
  label: string;
  sortKey: SortKey;
  current: SortKey;
  dir: "asc" | "desc";
  onToggle: (k: SortKey) => void;
  align?: "left" | "right";
}) {
  return (
    <TableHead className={cn(align === "right" && "text-right")}>
      <button
        type="button"
        onClick={() => onToggle(sortKey)}
        className={cn(
          "inline-flex items-center gap-1 text-xs font-medium uppercase tracking-wide transition-colors hover:text-foreground",
          current === sortKey && "text-bronze-dark",
          align === "right" && "flex-row-reverse",
        )}
        aria-label={`Sort by ${label}`}
      >
        {label}
        {current === sortKey ? (
          dir === "desc" ? (
            <ArrowDown className="h-3 w-3" />
          ) : (
            <ArrowUp className="h-3 w-3" />
          )
        ) : (
          <ArrowUpDown className="h-3 w-3 opacity-40" />
        )}
      </button>
    </TableHead>
  );
}

function EligibilityCell({ text, productName }: { text: string; productName: string }) {
  return (
    <div className="flex items-center gap-1">
      <span className="max-w-[140px] truncate text-sm text-muted-foreground" title={text}>
        {text}
      </span>
      <Dialog>
        <DialogTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 shrink-0 text-muted-foreground hover:text-bronze-dark"
            aria-label={`Full eligibility criteria for ${productName}`}
          >
            <Info className="h-4 w-4" />
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{productName} — eligibility</DialogTitle>
            <DialogDescription>Indicative criteria compiled from the bank's published product page.</DialogDescription>
          </DialogHeader>
          <p className="text-sm leading-relaxed">{text}</p>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function BankTable({
  sorted,
  sortKey,
  dir,
  onToggleSort,
  expanded,
  onExpandedChange,
  compare,
  onToggleCompare,
}: {
  sorted: ProductView[];
  sortKey: SortKey;
  dir: "asc" | "desc";
  onToggleSort: (k: SortKey) => void;
  expanded: string | null;
  onExpandedChange: (id: string | null) => void;
  compare: string[];
  onToggleCompare: (id: string) => void;
}) {
  return (
    <div className="mt-4 overflow-x-auto rounded-lg border bg-card shadow-sm">
      <Table className="min-w-[900px]">
        <TableHeader className="bg-muted">
          <TableRow className="hover:bg-muted">
            <TableHead className="w-10">
              <span className="sr-only">Compare</span>
            </TableHead>
            <SortHead label="Bank" sortKey="bankName" current={sortKey} dir={dir} onToggle={onToggleSort} />
            <TableHead>Product</TableHead>
            <TableHead>Type</TableHead>
            <SortHead label="Rate p.a." sortKey="rateFrom" current={sortKey} dir={dir} onToggle={onToggleSort} />
            <SortHead label="Margin" sortKey="margin" current={sortKey} dir={dir} onToggle={onToggleSort} align="right" />
            <SortHead label="Max tenure" sortKey="maxTenure" current={sortKey} dir={dir} onToggle={onToggleSort} align="right" />
            <SortHead label="Lock-in" sortKey="lockInYears" current={sortKey} dir={dir} onToggle={onToggleSort} align="right" />
            <TableHead className={WIDE_ONLY}>Eligibility</TableHead>
            <TableHead className={WIDE_ONLY}>Last verified</TableHead>
            <TableHead className="w-16">
              <span className="sr-only">Details</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sorted.map((p) => {
            const isExpanded = expanded === p.id;
            const checked = compare.includes(p.id);
            return (
              <Fragment key={p.id}>
                <TableRow className={cn(isExpanded && "bg-muted/50")}>
                  <TableCell>
                    <Checkbox
                      aria-label={`Compare ${p.bankName} ${p.productName}`}
                      checked={checked}
                      disabled={!checked && compare.length >= MAX_COMPARE}
                      onCheckedChange={() => onToggleCompare(p.id)}
                    />
                  </TableCell>
                  <TableCell className="min-w-[140px] max-w-[160px] whitespace-normal">
                    <a
                      href={p.bankWebsite ?? "#"}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium hover:text-bronze-dark"
                    >
                      {p.bankName}
                      {p.bankWebsite && <ExternalLink className="ml-1 inline h-3 w-3 align-baseline text-muted-foreground" />}
                    </a>
                  </TableCell>
                  <TableCell className="min-w-[140px] max-w-[190px] whitespace-normal font-medium">{p.productName}</TableCell>
                  <TableCell>
                    {p.type === "ISLAMIC" ? (
                      <Badge variant="outline" className="border-bronze-light bg-bronze-50 text-bronze-dark">
                        Islamic
                      </Badge>
                    ) : (
                      <Badge className="bg-charcoal text-white hover:bg-charcoal">Conventional</Badge>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-medium tabular-nums">{rateLabel(p)}</TableCell>
                  <TableCell className="text-right tabular-nums">{p.margin}%</TableCell>
                  <TableCell className="text-right tabular-nums">{p.maxTenure} yrs</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {p.lockInYears != null ? `${p.lockInYears} yrs` : "—"}
                  </TableCell>
                  <TableCell className={WIDE_ONLY}>
                    {p.eligibility ? (
                      <EligibilityCell text={p.eligibility} productName={`${p.bankName} ${p.productName}`} />
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className={cn(WIDE_ONLY, "text-sm text-muted-foreground")}>
                    {p.lastVerifiedLabel ?? "—"}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground hover:text-bronze-dark"
                      onClick={() => onExpandedChange(isExpanded ? null : p.id)}
                      aria-expanded={isExpanded}
                      aria-label={`${isExpanded ? "Hide" : "Show"} details for ${p.productName}`}
                    >
                      {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </Button>
                  </TableCell>
                </TableRow>
                {isExpanded && <BankProductDetails key={`${p.id}-details`} product={p} />}
              </Fragment>
            );
          })}
          {sorted.length === 0 && (
            <TableRow>
              <TableCell colSpan={11} className="py-10 text-center text-sm text-muted-foreground">
                No products match the current filters. Relax the rate, margin or tenure filters to see more.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
