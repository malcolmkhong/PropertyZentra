import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Coins } from "lucide-react";
import { db } from "@/lib/core/db";
import { getSessionUser } from "@/lib/auth/server/session";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveTierInfo } from "@/features/member-tier-management";

export const metadata: Metadata = { title: "My Tier" };

export default async function AccountTierPage() {
  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect("/login?callbackUrl=/account/tier");

  const user =
    (sessionUser.id
      ? await db.user.findUnique({ where: { id: sessionUser.id }, select: { id: true } })
      : null) ??
    (await db.user.findUnique({ where: { email: sessionUser.email }, select: { id: true } }));
  if (!user) redirect("/login?callbackUrl=/account/tier");

  const tier = await resolveTierInfo(user.id, "USER");

  return (
    <>
      <PageHeader
        title="My Tier"
        description="Your current access level and what is included."
        crumbs={[{ label: "My Account", href: "/account" }, { label: "My Tier" }]}
      />
      <div className="mt-6 max-w-3xl">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-950/10 text-amber-800">
                <Coins className="h-5 w-5" />
              </div>
              <div>
                <CardTitle>{tier?.label ?? "No tier assigned"}</CardTitle>
                <CardDescription>{tier?.summary ?? "Your current access level."}</CardDescription>
              </div>
              {tier?.label && <Badge className="ml-auto border-amber-800/20 bg-amber-950/5 text-amber-900">{tier.label}</Badge>}
            </div>
          </CardHeader>
          <CardContent>
            {tier?.benefits.length ? (
              <ul className="space-y-2 text-sm">
                {tier.benefits.map((benefit) => (
                  <li key={benefit} className="flex gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-700" />
                    <span>{benefit}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No tier benefits have been configured yet.</p>
            )}
            {tier?.next && (
              <div className="mt-6 rounded-lg border border-dashed p-4 text-sm">
                <p className="font-medium">Next tier: {tier.next}</p>
                {tier.nextHow && <p className="mt-1 text-muted-foreground">{tier.nextHow}</p>}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
