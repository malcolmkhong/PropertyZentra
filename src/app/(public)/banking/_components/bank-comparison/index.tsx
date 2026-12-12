"use client";

/** Bank comparison island: filter / sort / expand / compare state; composes filters, products table and compare panel. */
import { useMemo, useState } from "react";
import { BankFilters } from "./bank-filters";
import { BankTable } from "./bank-table";
import { BankComparePanel } from "./bank-compare-panel";
import { MAX_COMPARE, type ProductView, type SortKey, type TypeFilter } from "./bank-types";

export type { ProductView } from "./bank-types";

/** Full banking comparison island: filters, sortable table, details rows, compare panel. */
export default function BankComparison({ products }: { products: ProductView[] }) {
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("ALL");
  const [maxRate, setMaxRate] = useState(5.0);
  const [minMargin, setMinMargin] = useState("ANY");
  const [minTenure, setMinTenure] = useState("ANY");
  const [sortKey, setSortKey] = useState<SortKey>("rateFrom");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [comparedIds, setComparedIds] = useState<string[]>([]);

  const filtered = useMemo(() => {
    return products.filter((product) => {
      if (typeFilter !== "ALL" && product.type !== typeFilter) return false;
      if (product.rateFrom > maxRate) return false;
      if (minMargin !== "ANY" && product.margin < Number(minMargin)) return false;
      if (minTenure !== "ANY" && product.maxTenure < Number(minTenure)) return false;
      return true;
    });
  }, [products, typeFilter, maxRate, minMargin, minTenure]);

  const sorted = useMemo(() => {
    const copy = [...filtered];
    copy.sort((a, b) => {
      let comparison = 0;
      if (sortKey === "bankName") comparison = a.bankName.localeCompare(b.bankName);
      else if (sortKey === "lockInYears") comparison = (a.lockInYears ?? 0) - (b.lockInYears ?? 0);
      else comparison = a[sortKey] - b[sortKey];
      return sortDirection === "asc" ? comparison : -comparison;
    });
    return copy;
  }, [filtered, sortKey, sortDirection]);

  const compared = useMemo(
    () =>
      comparedIds
        .map((id) => products.find((product) => product.id === id))
        .filter((product): product is ProductView => !!product),
    [comparedIds, products],
  );

  function toggleSort(key: SortKey) {
    if (key === sortKey) setSortDirection((direction) => (direction === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDirection("asc");
    }
  }

  function toggleCompare(id: string) {
    setComparedIds((prev) => {
      if (prev.includes(id)) return prev.filter((comparedId) => comparedId !== id);
      if (prev.length >= MAX_COMPARE) return prev;
      return [...prev, id];
    });
  }

  return (
    <div>
      {/* Filters */}
      <BankFilters
        typeFilter={typeFilter}
        onTypeFilterChange={setTypeFilter}
        maxRate={maxRate}
        onMaxRateChange={setMaxRate}
        minMargin={minMargin}
        onMinMarginChange={setMinMargin}
        minTenure={minTenure}
        onMinTenureChange={setMinTenure}
        shownCount={sorted.length}
        totalCount={products.length}
      />

      {/* Table */}
      <BankTable
        sorted={sorted}
        sortKey={sortKey}
        dir={sortDirection}
        onToggleSort={toggleSort}
        expanded={expanded}
        onExpandedChange={setExpanded}
        compare={comparedIds}
        onToggleCompare={toggleCompare}
      />

      {/* Spacer so the sticky compare panel never covers the last rows */}
      {compared.length > 0 && <div className="h-56" aria-hidden="true" />}

      {/* Sticky compare panel */}
      {compared.length > 0 && <BankComparePanel compared={compared} onClear={() => setComparedIds([])} />}
    </div>
  );
}
