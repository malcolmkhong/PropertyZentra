import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/core/db";
import { getSessionUser } from "@/lib/auth/server/session";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Bell } from "lucide-react";
import { AlertRow } from "./_components/alert-row";
import { NewAlertDialog } from "./_components/new-alert-dialog";

export const metadata: Metadata = {
  title: "Price Alerts",
  description:
    "Your PropertyZentra price alerts — get notified when listings or areas move below or above your target prices.",
};

export default async function AlertsPage() {
  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect("/login?callbackUrl=/account/alerts");

  const user =
    (sessionUser.id
      ? await db.user.findUnique({ where: { id: sessionUser.id }, select: { id: true } })
      : null) ??
    (await db.user.findUnique({ where: { email: sessionUser.email }, select: { id: true } }));
  if (!user) redirect("/login?callbackUrl=/account/alerts");

  const [alerts, areas] = await Promise.all([
    db.priceAlert.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      include: {
        property: { select: { slug: true, title: true, price: true } },
        area: { select: { name: true, slug: true } },
      },
    }),
    db.area.findMany({ select: { id: true, name: true, slug: true }, orderBy: { name: "asc" } }),
  ]);

  const activeCount = alerts.filter((priceAlert) => priceAlert.active).length;

  return (
    <>
      <PageHeader
        title="Price Alerts"
        description={
          alerts.length > 0
            ? `${alerts.length} alert${alerts.length === 1 ? "" : "s"} — ${activeCount} active. We check asking prices continuously and email you when a target is crossed.`
            : "Set a target price and we will email you the moment it is crossed."
        }
        crumbs={[{ label: "My Account", href: "/account" }, { label: "Price Alerts" }]}
        actions={<NewAlertDialog areas={areas} />}
      />

      <div className="mt-6">
        {alerts.length === 0 ? (
          <EmptyState
            icon={Bell}
            title="No price alerts yet"
            description="Create an alert on a specific listing or an entire area. When the asking price crosses your target, we email you immediately."
            action={
              areas.length > 0 ? (
                <NewAlertDialog areas={areas} />
              ) : (
                <Button asChild>
                  <Link href="/properties">Browse listings</Link>
                </Button>
              )
            }
          />
        ) : (
          <div className="flex flex-col gap-3">
            {alerts.map((priceAlert) => {
              const property = priceAlert.property;
              const area = priceAlert.area;
              const currentPrice = property ? property.price : null;
              const met =
                property && currentPrice != null
                  ? priceAlert.condition === "BELOW"
                    ? currentPrice <= priceAlert.targetPrice
                    : currentPrice >= priceAlert.targetPrice
                  : null;
              return (
                <AlertRow
                  key={priceAlert.id}
                  id={priceAlert.id}
                  kind={property ? "property" : "area"}
                  label={property ? property.title : area?.name || "Unknown area"}
                  href={property ? `/property/${property.slug}` : area ? `/areas/${area.slug}` : "/areas"}
                  targetPrice={priceAlert.targetPrice}
                  condition={priceAlert.condition}
                  active={priceAlert.active}
                  currentPrice={currentPrice}
                  met={met}
                  createdAt={priceAlert.createdAt.toISOString()}
                />
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
