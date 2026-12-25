/**
 * [INPUT]: depends on cached public area market statistics and transaction rows from @/lib/core/db and public-cache
 * [OUTPUT]: exports the PriceIntelligence streamed server component
 * [POS]: streamed section of the public property detail page; renders asking price history, area median comparison and recent area transactions from a shared 60-second cache entry
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { TrendingDown, TrendingUp } from "lucide-react";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { parseList, formatDate, formatRM, formatPsf, formatSqft, labelize } from "@/lib/core/format";

type PricePoint = { price: number; date: string };

const loadPriceIntelligence = cachedPublicQuery(
  async (areaId: string | null, areaSlug: string | null) => {
    const [areaStat, transactions] = await Promise.all([
      areaSlug
        ? db.marketStatistic.findFirst({
            where: { scope: "AREA", scopeValue: areaSlug },
            orderBy: { period: "desc" },
          })
        : Promise.resolve(null),
      areaId
        ? db.transaction.findMany({
            where: { areaId },
            orderBy: { date: "desc" },
            take: 8,
          })
        : Promise.resolve([]),
    ]);
    return { areaStat, transactions };
  },
  ["public-property-price-intelligence"],
  { revalidate: 60, tags: [PUBLIC_CACHE_TAGS.market, PUBLIC_CACHE_TAGS.areas] },
);

export async function PriceIntelligence({
  areaId,
  areaSlug,
  areaName,
  psf,
  priceHistoryJson,
}: {
  areaId: string | null;
  areaSlug?: string | null;
  areaName?: string | null;
  psf: number | null;
  priceHistoryJson: string | null;
}) {
  const { areaStat, transactions } = await loadPriceIntelligence(areaId, areaSlug ?? null);

  const history = parseList<PricePoint>(priceHistoryJson)
    .filter((point) => point && typeof point.price === "number")
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  const areaMedianPsf = areaStat?.medianPsf ?? null;
  const differencePct =
    psf != null && areaMedianPsf != null && areaMedianPsf > 0 ? ((psf - areaMedianPsf) / areaMedianPsf) * 100 : null;
  const barScaleMax = psf != null && areaMedianPsf != null ? Math.max(psf, areaMedianPsf) : null;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        {history.length > 0 ? (
          <div className="rounded-lg border bg-card p-4 shadow-sm sm:p-5">
            <h3 className="text-sm font-semibold text-foreground">Asking price history</h3>
            <ol className="mt-4 space-y-0">
              {history.map((point, index) => {
                const previousPoint = history[index - 1];
                const changePct =
                  previousPoint && previousPoint.price > 0 ? ((point.price - previousPoint.price) / previousPoint.price) * 100 : null;
                return (
                  <li key={`${point.date}-${point.price}`} className="relative flex gap-3 pb-5 last:pb-0">
                    {index < history.length - 1 && (
                      <span aria-hidden className="absolute left-[7px] top-4 h-full w-px bg-border" />
                    )}
                    <span
                      aria-hidden
                      className="relative mt-1.5 h-3.5 w-3.5 shrink-0 rounded-full border-2 border-bronze bg-card"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-foreground">{formatRM(point.price)}</p>
                      <p className="text-xs text-muted-foreground">{formatDate(point.date)}</p>
                      {changePct != null && changePct !== 0 && (
                        <p
                          className={
                            changePct < 0
                              ? "mt-1 inline-flex items-center gap-1 text-xs font-medium text-emerald-700"
                              : "mt-1 inline-flex items-center gap-1 text-xs font-medium text-bronze-dark"
                          }
                        >
                          {changePct < 0 ? (
                            <TrendingDown className="h-3 w-3" aria-hidden />
                          ) : (
                            <TrendingUp className="h-3 w-3" aria-hidden />
                          )}
                          {changePct < 0 ? "" : "+"}
                          {changePct.toFixed(1)}% vs previous asking price
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        ) : (
          <div className="rounded-lg border bg-card p-4 shadow-sm sm:p-5">
            <h3 className="text-sm font-semibold text-foreground">Asking price history</h3>
            <p className="mt-3 text-sm text-muted-foreground">
              No recorded price changes for this listing yet.
            </p>
          </div>
        )}

        <div className="rounded-lg border bg-card p-4 shadow-sm sm:p-5">
          <h3 className="text-sm font-semibold text-foreground">Asking price vs area median</h3>
          {psf != null && areaMedianPsf != null && barScaleMax != null ? (
            <div className="mt-4 space-y-4">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Asking psf</span>
                  <span className="font-semibold text-foreground">{formatPsf(psf)}</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-bronze"
                    style={{ width: `${Math.max(4, (psf / barScaleMax) * 100)}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">
                    {areaName ?? "Area"} median psf · {areaStat?.source ?? "NAPIC (sample)"}, {areaStat?.period ?? ""}
                  </span>
                  <span className="font-semibold text-foreground">{formatPsf(areaMedianPsf)}</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-charcoal"
                    style={{ width: `${Math.max(4, (areaMedianPsf / barScaleMax) * 100)}%` }}
                  />
                </div>
              </div>
              {differencePct != null && (
                <p className="text-sm text-muted-foreground">
                  Asking price is{" "}
                  <span className={differencePct <= 0 ? "font-semibold text-emerald-700" : "font-semibold text-bronze-dark"}>
                    {Math.abs(differencePct).toFixed(1)}% {differencePct <= 0 ? "below" : "above"}
                  </span>{" "}
                  the {areaName ?? "area"} median psf
                  {differencePct <= 0 ? " — potentially good value for the neighbourhood." : "."}
                </p>
              )}
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">
              Not enough data to compare this listing with the area median yet.
            </p>
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border bg-card shadow-sm">
        <div className="border-b px-4 py-3.5 sm:px-5">
          <h3 className="text-sm font-semibold text-foreground">
            Recent transactions in {areaName ?? "this area"}
          </h3>
        </div>
        {transactions.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground sm:px-5">
            No recorded transactions for this area yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium sm:px-5">Date</th>
                  <th className="px-4 py-2.5 font-medium sm:px-5">Type</th>
                  <th className="px-4 py-2.5 font-medium sm:px-5">Size</th>
                  <th className="px-4 py-2.5 font-medium sm:px-5">PSF</th>
                  <th className="px-4 py-2.5 text-right font-medium sm:px-5">Price</th>
                  <th className="px-4 py-2.5 font-medium sm:px-5" />
                </tr>
              </thead>
              <tbody>
                {transactions.map((transaction) => (
                  <tr key={transaction.id} className="border-b last:border-0">
                    <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground sm:px-5">{formatDate(transaction.date)}</td>
                    <td className="px-4 py-2.5 sm:px-5">{labelize(transaction.propertyType)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 sm:px-5">{formatSqft(transaction.size)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 sm:px-5">{formatRM(transaction.psf)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-medium sm:px-5">{formatRM(transaction.price)}</td>
                    <td className="px-4 py-2.5 sm:px-5">
                      {transaction.isSample && (
                        <span className="rounded-full border border-bronze-100 bg-bronze-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-bronze-dark">
                          Sample
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="border-t bg-muted/30 px-4 py-2.5 text-xs text-muted-foreground sm:px-5">
          Sample market data for demonstration — official NAPIC/JPPH figures will replace them when the live source is connected.
        </p>
      </div>
    </div>
  );
}
