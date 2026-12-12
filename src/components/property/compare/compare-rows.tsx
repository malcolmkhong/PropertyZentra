/** Listing comparison: the feature row definitions (value for "Best" highlighting + cell renderer) of the comparison table. */
import Link from "next/link";
import { formatRM, formatSqft, labelize, TENURE_LABELS } from "@/lib/core/format";
import { monthlyRepayment, pricePerSqft, type RowDef } from "./compare-types";

/** Builds the comparison rows; price-based "Best" values only apply when every listing is for sale. */
export function buildCompareRows(allSale: boolean): RowDef[] {
  return [
    {
      label: "Asking price",
      value: (p) => (allSale ? p.price : null),
      render: (p) => `${formatRM(p.price)}${p.listingType === "RENT" ? " /mo" : ""}`,
      best: "low",
      bestOnlyIfAllSale: true,
    },
    {
      label: "Price psf",
      value: (p) => (allSale ? pricePerSqft(p) : null),
      render: (p) => (pricePerSqft(p) != null ? `${formatRM(pricePerSqft(p))}/sqft` : "—"),
      best: "low",
      bestOnlyIfAllSale: true,
    },
    {
      label: "Built-up",
      value: (p) => p.builtUp,
      render: (p) => formatSqft(p.builtUp),
      best: "high",
    },
    {
      label: "Bedrooms",
      value: (p) => p.bedrooms,
      render: (p) => p.bedrooms,
      best: "high",
    },
    {
      label: "Bathrooms",
      value: (p) => p.bathrooms,
      render: (p) => p.bathrooms,
      best: "high",
    },
    {
      label: "Car parks",
      value: (p) => p.carParks,
      render: (p) => p.carParks,
      best: "high",
    },
    {
      label: "Tenure",
      value: () => null,
      render: (p) => TENURE_LABELS[p.tenure] ?? labelize(p.tenure),
    },
    {
      label: "Furnishing",
      value: () => null,
      render: (p) => (p.furnish ? labelize(p.furnish) : "—"),
    },
    {
      label: "Condition",
      value: () => null,
      render: (p) => (p.condition ? labelize(p.condition) : "—"),
    },
    {
      label: "Maintenance fee",
      value: (p) => p.maintenanceFee ?? null,
      render: (p) => (p.maintenanceFee ? `${formatRM(p.maintenanceFee)}/mo` : "—"),
      best: "low",
    },
    {
      label: "Property type",
      value: () => null,
      render: (p) => labelize(p.propertyType),
    },
    {
      label: "Area",
      value: () => null,
      render: (p) =>
        p.area ? (
          <Link href={`/areas/${p.area.slug}`} className="font-medium text-bronze-dark hover:underline">
            {p.area.name}
          </Link>
        ) : (
          "—"
        ),
    },
    {
      label: "Project",
      value: () => null,
      render: (p) =>
        p.project ? (
          <Link href={`/projects/${p.project.slug}`} className="font-medium text-bronze-dark hover:underline">
            {p.project.name}
          </Link>
        ) : (
          "—"
        ),
    },
    {
      label: "Est. monthly repayment",
      value: (p) => (allSale ? monthlyRepayment(p.price) : null),
      render: (p) => {
        if (p.listingType !== "SALE") return "—";
        const repayment = monthlyRepayment(p.price);
        return repayment != null ? `${formatRM(repayment)}/mo` : "—";
      },
      best: "low",
      bestOnlyIfAllSale: true,
    },
  ];
}
