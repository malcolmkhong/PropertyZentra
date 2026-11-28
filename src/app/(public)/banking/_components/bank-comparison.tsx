"use client";

import { Fragment, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Info,
  X,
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
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatRM } from "@/lib/format";
import { cn } from "@/lib/utils";
import { monthlyInstalment } from "../../home-loan/_components/loan-math";
import { SliderField } from "../../home-loan/_components/slider-field";

export type ProductView = {
  id: string;
  bankName: string;
  bankWebsite: string | null;
  productName: string;
  type: string; // CONVENTIONAL | ISLAMIC
  rateFrom: number;
  rateTo: number | null;
  margin: number;
  maxTenure: number;
  lockInYears: number | null;
  eligibility: string | null;
  lastVerifiedLabel: string | null;
  fees: { label: string; value: string }[];
  features: string[];
  sourceUrl: string | null;
};

type SortKey = "bankName" | "rateFrom" | "margin" | "maxTenure" | "lockInYears";
type TypeFilter = "ALL" | "CONVENTIONAL" | "ISLAMIC";

const EXAMPLE_LOAN = 500_000;
const EXAMPLE_TENURE = 35;
const MAX_COMPARE = 3;

function rateLabel(p: ProductView): string {
  return p.rateTo != null && Math.abs(p.rateTo - p.rateFrom) > 0.001
    ? `${p.rateFrom.toFixed(2)}% - ${p.rateTo.toFixed(2)}%`
    : `${p.rateFrom.toFixed(2)}%`;
}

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
    <div className="flex items-center gap-1.5">
      <span className="max-w-[180px] truncate text-sm text-muted-foreground" title={text}>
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

/** Full banking comparison island: filters, sortable table, details rows, compare panel. */
export default function BankComparison({ products }: { products: ProductView[] }) {
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("ALL");
  const [maxRate, setMaxRate] = useState(5.0);
  const [minMargin, setMinMargin] = useState("ANY");
  const [minTenure, setMinTenure] = useState("ANY");
  const [sortKey, setSortKey] = useState<SortKey>("rateFrom");
  const [dir, setDir] = useState<"asc" | "desc">("asc");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [compare, setCompare] = useState<string[]>([]);

  const filtered = useMemo(() => {
    return products.filter((p) => {
      if (typeFilter !== "ALL" && p.type !== typeFilter) return false;
      if (p.rateFrom > maxRate) return false;
      if (minMargin !== "ANY" && p.margin < Number(minMargin)) return false;
      if (minTenure !== "ANY" && p.maxTenure < Number(minTenure)) return false;
      return true;
    });
  }, [products, typeFilter, maxRate, minMargin, minTenure]);

  const sorted = useMemo(() => {
    const copy = [...filtered];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortKey === "bankName") cmp = a.bankName.localeCompare(b.bankName);
      else if (sortKey === "lockInYears") cmp = (a.lockInYears ?? 0) - (b.lockInYears ?? 0);
      else cmp = a[sortKey] - b[sortKey];
      return dir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [filtered, sortKey, dir]);

  const compared = useMemo(
    () => compare.map((id) => products.find((p) => p.id === id)).filter((p): p is ProductView => !!p),
    [compare, products],
  );

  function toggleSort(k: SortKey) {
    if (k === sortKey) setDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(k);
      setDir("asc");
    }
  }

  function toggleCompare(id: string) {
    setCompare((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_COMPARE) return prev;
      return [...prev, id];
    });
  }

  const typeChips: { value: TypeFilter; label: string }[] = [
    { value: "ALL", label: "All" },
    { value: "CONVENTIONAL", label: "Conventional" },
    { value: "ISLAMIC", label: "Islamic" },
  ];

  return (
    <div>
      {/* Filters */}
      <div className="rounded-lg border bg-card p-4 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:gap-6">
          <div className="shrink-0">
            <Label className="mb-2 block text-sm text-muted-foreground">Financing type</Label>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by financing type">
              {typeChips.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => setTypeFilter(c.value)}
                  aria-pressed={typeFilter === c.value}
                  className={cn(
                    "min-h-11 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors sm:min-h-9",
                    typeFilter === c.value
                      ? "border-charcoal bg-charcoal text-white"
                      : "border-border bg-card text-muted-foreground hover:border-bronze hover:text-foreground",
                  )}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <div className="w-full lg:max-w-[240px]">
            <SliderField
              id="bank-max-rate"
              label="Max indicative rate"
              display={`${maxRate.toFixed(2)}%`}
              min={3}
              max={5}
              step={0.05}
              value={maxRate}
              onChange={setMaxRate}
            />
          </div>
          <div className="w-[150px]">
            <Label className="mb-2 block text-sm text-muted-foreground">Min margin</Label>
            <Select value={minMargin} onValueChange={setMinMargin}>
              <SelectTrigger aria-label="Minimum financing margin" className="min-h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ANY">Any</SelectItem>
                <SelectItem value="60">60% +</SelectItem>
                <SelectItem value="70">70% +</SelectItem>
                <SelectItem value="80">80% +</SelectItem>
                <SelectItem value="90">90% +</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="w-[150px]">
            <Label className="mb-2 block text-sm text-muted-foreground">Max tenure</Label>
            <Select value={minTenure} onValueChange={setMinTenure}>
              <SelectTrigger aria-label="Minimum maximum tenure" className="min-h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ANY">Any</SelectItem>
                <SelectItem value="20">20 yrs +</SelectItem>
                <SelectItem value="25">25 yrs +</SelectItem>
                <SelectItem value="30">30 yrs +</SelectItem>
                <SelectItem value="35">35 yrs</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Showing {sorted.length} of {products.length} active products. Tick up to {MAX_COMPARE} to compare below.
        </p>
      </div>

      {/* Table */}
      <div className="mt-4 overflow-x-auto rounded-lg border bg-card shadow-sm">
        <Table className="min-w-[900px]">
          <TableHeader className="bg-muted">
            <TableRow className="hover:bg-muted">
              <TableHead className="w-10">
                <span className="sr-only">Compare</span>
              </TableHead>
              <SortHead label="Bank" sortKey="bankName" current={sortKey} dir={dir} onToggle={toggleSort} />
              <TableHead>Product</TableHead>
              <TableHead>Type</TableHead>
              <SortHead label="Rate p.a." sortKey="rateFrom" current={sortKey} dir={dir} onToggle={toggleSort} />
              <SortHead label="Margin" sortKey="margin" current={sortKey} dir={dir} onToggle={toggleSort} align="right" />
              <SortHead label="Max tenure" sortKey="maxTenure" current={sortKey} dir={dir} onToggle={toggleSort} align="right" />
              <SortHead label="Lock-in" sortKey="lockInYears" current={sortKey} dir={dir} onToggle={toggleSort} align="right" />
              <TableHead>Eligibility</TableHead>
              <TableHead>Last verified</TableHead>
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
                        onCheckedChange={() => toggleCompare(p.id)}
                      />
                    </TableCell>
                    <TableCell>
                      <a
                        href={p.bankWebsite ?? "#"}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium hover:text-bronze-dark"
                      >
                        {p.bankName}
                        {p.bankWebsite && <ExternalLink className="h-3 w-3 text-muted-foreground" />}
                      </a>
                    </TableCell>
                    <TableCell className="max-w-[220px] font-medium">{p.productName}</TableCell>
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
                    <TableCell>
                      {p.eligibility ? (
                        <EligibilityCell text={p.eligibility} productName={`${p.bankName} ${p.productName}`} />
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                      {p.lastVerifiedLabel ?? "—"}
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-bronze-dark"
                        onClick={() => setExpanded(isExpanded ? null : p.id)}
                        aria-expanded={isExpanded}
                        aria-label={`${isExpanded ? "Hide" : "Show"} details for ${p.productName}`}
                      >
                        {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      </Button>
                    </TableCell>
                  </TableRow>
                  {isExpanded && (
                    <TableRow key={`${p.id}-details`}>
                      <TableCell colSpan={11} className="bg-muted/30 px-4 py-5 sm:px-6">
                        <div className="grid gap-5 md:grid-cols-3">
                          <div>
                            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                              Fees
                            </p>
                            {p.fees.length ? (
                              <ul className="space-y-1.5 text-sm">
                                {p.fees.map((f, i) => (
                                  <li key={i} className="flex flex-col">
                                    <span className="font-medium">{f.label}</span>
                                    <span className="text-muted-foreground">{f.value}</span>
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <p className="text-sm text-muted-foreground">Not published.</p>
                            )}
                          </div>
                          <div>
                            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                              Features
                            </p>
                            {p.features.length ? (
                              <ul className="space-y-1.5 text-sm">
                                {p.features.map((f, i) => (
                                  <li key={i} className="flex gap-2">
                                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-bronze" />
                                    {f}
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <p className="text-sm text-muted-foreground">Not published.</p>
                            )}
                          </div>
                          <div className="space-y-3">
                            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                              Source
                            </p>
                            {p.sourceUrl ? (
                              <a
                                href={p.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-sm font-medium text-bronze-dark hover:underline"
                              >
                                Official bank page
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            ) : (
                              <p className="text-sm text-muted-foreground">No source link.</p>
                            )}
                            <p className="text-xs text-muted-foreground">
                              Indicative rates — verify with the bank before applying.
                            </p>
                          </div>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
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

      {/* Spacer so the sticky compare panel never covers the last rows */}
      {compared.length > 0 && <div className="h-56" aria-hidden="true" />}

      {/* Sticky compare panel */}
      {compared.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 shadow-[0_-4px_16px_rgba(37,43,48,0.10)] backdrop-blur supports-[backdrop-filter]:bg-card/90">
          <div className="mx-auto max-w-7xl px-4 py-3 lg:px-8">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-medium">
                Compare ({compared.length}/{MAX_COMPARE})
                {compared.length < 2 && (
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    select at least one more product to compare side by side
                  </span>
                )}
              </p>
              <Button variant="ghost" size="sm" className="min-h-9 gap-1.5" onClick={() => setCompare([])}>
                <X className="h-3.5 w-3.5" />
                Clear
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-sm">
                <thead>
                  <tr>
                    <th className="w-28 py-1.5 pr-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Product
                    </th>
                    {compared.map((p) => (
                      <th key={p.id} className="px-3 py-1.5 text-left font-medium">
                        {p.bankName} — {p.productName}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t">
                    <td className="py-1.5 pr-3 text-muted-foreground">Rate p.a.</td>
                    {compared.map((p) => (
                      <td key={p.id} className="px-3 py-1.5 tabular-nums">
                        {rateLabel(p)}
                      </td>
                    ))}
                  </tr>
                  <tr className="border-t">
                    <td className="py-1.5 pr-3 text-muted-foreground">Margin</td>
                    {compared.map((p) => (
                      <td key={p.id} className="px-3 py-1.5 tabular-nums">
                        {p.margin}%
                      </td>
                    ))}
                  </tr>
                  <tr className="border-t">
                    <td className="py-1.5 pr-3 text-muted-foreground">Max tenure</td>
                    {compared.map((p) => (
                      <td key={p.id} className="px-3 py-1.5 tabular-nums">
                        {p.maxTenure} yrs
                      </td>
                    ))}
                  </tr>
                  <tr className="border-t">
                    <td className="py-1.5 pr-3 text-muted-foreground">Lock-in</td>
                    {compared.map((p) => (
                      <td key={p.id} className="px-3 py-1.5 tabular-nums">
                        {p.lockInYears != null ? `${p.lockInYears} yrs` : "—"}
                      </td>
                    ))}
                  </tr>
                  <tr className="border-t">
                    <td className="py-1.5 pr-3 text-muted-foreground">
                      RM500k / 35 yrs monthly
                    </td>
                    {compared.map((p) => (
                      <td key={p.id} className="px-3 py-1.5 font-semibold tabular-nums text-bronze-dark">
                        {formatRM(monthlyInstalment(EXAMPLE_LOAN, p.rateFrom, EXAMPLE_TENURE))}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
