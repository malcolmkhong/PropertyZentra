"use client";

/**
 * Bank comparison: expanded details row (fees, features and official source link) shown under a product.
 * Below xl it also carries the eligibility and last-verified values whose table columns are hidden there.
 */
import { ExternalLink } from "lucide-react";
import { TableCell, TableRow } from "@/components/ui/table";
import type { ProductView } from "./bank-types";

export function BankProductDetails({ product }: { product: ProductView }) {
  return (
    <TableRow>
      <TableCell colSpan={11} className="whitespace-normal bg-muted/30 px-4 py-5 sm:px-6">
        <div className="grid gap-5 md:grid-cols-3">
          <div className="grid gap-5 sm:grid-cols-[1fr_auto] md:col-span-3 xl:hidden">
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Eligibility
              </p>
              <p className="text-sm leading-relaxed">{product.eligibility ?? "Not published."}</p>
            </div>
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Last verified
              </p>
              <p className="text-sm">{product.lastVerifiedLabel ?? "—"}</p>
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Fees
            </p>
            {product.fees.length ? (
              <ul className="space-y-1.5 text-sm">
                {product.fees.map((fee, index) => (
                  <li key={index} className="flex flex-col">
                    <span className="font-medium">{fee.label}</span>
                    <span className="text-muted-foreground">{fee.value}</span>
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
            {product.features.length ? (
              <ul className="space-y-1.5 text-sm">
                {product.features.map((feature, index) => (
                  <li key={index} className="flex gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-bronze" />
                    {feature}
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
            {product.sourceUrl ? (
              <a
                href={product.sourceUrl}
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
  );
}
