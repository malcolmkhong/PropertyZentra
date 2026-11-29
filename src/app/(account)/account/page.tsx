import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { StatCard } from "@/components/shared/stat-card";
import { PropertyCard } from "@/components/property/property-card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Bell,
  BookmarkCheck,
  CheckCircle2,
  Circle,
  Heart,
  MapPinned,
  ArrowRight,
  Sparkles,
  Inbox,
  CalendarClock,
  UserRoundPlus,
  Clock3,
} from "lucide-react";
import { ProfileForm } from "./_components/profile-form";

export const metadata: Metadata = {
  title: "My Account",
  description:
    "Your RumahIQ account overview — saved properties, saved searches, price alerts, profile settings and notification preferences.",
};

function AccountSectionHeading({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="font-serif text-xl font-semibold tracking-tight">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const welcome = sp.welcome === "1";
  const sessionUser = await getSessionUser();

  if (!sessionUser) {
    return (
      <>
        <PageHeader title="My Account" crumbs={[{ label: "My Account" }]} />
        <div className="mt-6">
          <EmptyState
            icon={Heart}
            title="Session not found"
            description="Your session may have expired. Please sign in again to view your account."
            action={
              <Button asChild>
                <Link href="/login?callbackUrl=/account">Sign in</Link>
              </Button>
            }
          />
        </div>
      </>
    );
  }

  const user =
    (sessionUser.id ? await db.user.findUnique({ where: { id: sessionUser.id } }) : null) ??
    (await db.user.findUnique({ where: { email: sessionUser.email } }));

  if (!user) {
    return (
      <>
        <PageHeader title="My Account" crumbs={[{ label: "My Account" }]} />
        <div className="mt-6">
          <EmptyState
            icon={Heart}
            title="Account unavailable"
            description="We could not load your profile. Please try signing out and back in."
          />
        </div>
      </>
    );
  }

  const [savedProperties, savedAreas, savedSearches, alerts, activeAlerts, recentSaved, myEnquiries, openEnquiries, myViewings, upcomingViewings] = await Promise.all([
    db.savedProperty.count({ where: { userId: user.id } }),
    db.savedArea.count({ where: { userId: user.id } }),
    db.savedSearch.count({ where: { userId: user.id } }),
    db.priceAlert.count({ where: { userId: user.id } }),
    db.priceAlert.count({ where: { userId: user.id, active: true } }),
    db.savedProperty.findMany({
      where: { userId: user.id },
      include: { property: { include: { area: { select: { name: true } } } } },
      orderBy: { createdAt: "desc" },
      take: 3,
    }),
    db.inquiry.count({ where: { userId: user.id } }),
    db.inquiry.count({ where: { userId: user.id, status: { not: "RESOLVED" } } }),
    db.appointment.count({ where: { userId: user.id } }),
    db.appointment.count({ where: { userId: user.id, status: { in: ["REQUESTED", "SCHEDULED"] } } }),
  ]);

  const checklist = [
    {
      label: "Save a property",
      description: "Build a shortlist of listings worth a second look.",
      done: savedProperties > 0,
      href: "/properties",
      cta: "Browse listings",
    },
    {
      label: "Save a search",
      description: "Re-run your filters anytime with one click.",
      done: savedSearches > 0,
      href: "/account/saved-searches",
      cta: "Go to saved searches",
    },
    {
      label: "Create an alert",
      description: "Get notified when prices hit your target.",
      done: alerts > 0,
      href: "/account/alerts",
      cta: "Go to price alerts",
    },
  ];
  const allDone = checklist.every((c) => c.done);

  return (
    <>
      <PageHeader
        title="My Account"
        description="Manage your profile, saved listings, searches and price alerts."
        crumbs={[{ label: "My Account" }]}
      />

      <div className="mt-6 flex flex-col gap-8">
        {welcome && (
          <Alert className="border-bronze/40 bg-bronze-50">
            <CheckCircle2 className="h-4 w-4 text-bronze-dark" />
            <AlertTitle className="text-bronze-dark">Account created</AlertTitle>
            <AlertDescription className="text-bronze-dark/80">
              Welcome to RumahIQ. Everything on this page works out of the box — start by saving a few listings or creating a price alert.
            </AlertDescription>
          </Alert>
        )}

        {/* Greeting card */}
        <section className="rounded-lg border bg-card p-4 shadow-sm sm:p-6" aria-label="Profile summary">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-bronze text-lg font-semibold text-white">
                {user.name ? user.name.charAt(0).toUpperCase() : "R"}
              </div>
              <div className="min-w-0">
                <h2 className="font-serif text-lg font-semibold leading-tight">
                  Hello, {user.name || "there"}
                </h2>
                <p className="truncate text-sm text-muted-foreground">{user.email}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <Badge className="bg-bronze-50 text-bronze-dark hover:bg-bronze-100">{user.role}</Badge>
                  <span className="text-xs text-muted-foreground">Member since {formatDate(user.createdAt)}</span>
                </div>
              </div>
            </div>
            {allDone && (
              <div className="flex items-center gap-2 rounded-md border border-bronze/30 bg-bronze-50 px-3 py-2 text-sm text-bronze-dark">
                <Sparkles className="h-4 w-4" /> Profile setup complete
              </div>
            )}
          </div>
          {user.agentStatus === "PENDING" && (
            <div className="mt-4 flex items-center gap-2 rounded-md border border-bronze/30 bg-bronze-50 px-3 py-2.5 text-sm text-bronze-dark">
              <Clock3 className="h-4 w-4 shrink-0" />
              Your agent application is being reviewed by our team — we will notify you once it is approved.
            </div>
          )}
          {user.agentStatus === "REJECTED" && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
              <span>Your agent application was not approved{user.agentReviewNote ? `: ${user.agentReviewNote}` : "."}</span>
              <Link href="/account/agent-application" className="font-medium underline underline-offset-4">
                Review and reapply
              </Link>
            </div>
          )}
          {user.role === "USER" && user.agentStatus === "NONE" && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2.5 text-sm">
              <span className="inline-flex items-center gap-2 text-muted-foreground">
                <UserRoundPlus className="h-4 w-4 text-bronze" />
                Are you a property agent? Apply for an agent account to list properties on RumahIQ.
              </span>
              <Link href="/account/agent-application" className="font-medium text-bronze-dark hover:underline">
                Become an agent
              </Link>
            </div>
          )}
        </section>

        {/* Stats row */}
        <section aria-label="Account statistics">
          <AccountSectionHeading title="Your activity" />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
            <Link href="/account/saved-properties" className="block rounded-lg transition-shadow hover:shadow-md">
              <StatCard label="Saved properties" value={savedProperties} icon={Heart} className="h-full" />
            </Link>
            <Link href="/account/saved-searches" className="block rounded-lg transition-shadow hover:shadow-md">
              <StatCard label="Saved searches" value={savedSearches} icon={BookmarkCheck} className="h-full" />
            </Link>
            <Link href="/account/alerts" className="block rounded-lg transition-shadow hover:shadow-md">
              <StatCard label="Price alerts" value={alerts} sub={`${activeAlerts} active`} icon={Bell} className="h-full" />
            </Link>
            <Link href="/areas" className="block rounded-lg transition-shadow hover:shadow-md">
              <StatCard
                label="Saved areas"
                value={savedAreas}
                sub={savedAreas > 0 ? "Saved from area guides" : "Save areas you research"}
                icon={MapPinned}
                className="h-full"
              />
            </Link>
            <Link href="/account/enquiries" className="block rounded-lg transition-shadow hover:shadow-md">
              <StatCard label="Enquiries" value={myEnquiries} sub={`${openEnquiries} open`} icon={Inbox} className="h-full" />
            </Link>
            <Link href="/account/viewings" className="block rounded-lg transition-shadow hover:shadow-md">
              <StatCard label="Viewing requests" value={myViewings} sub={`${upcomingViewings} upcoming`} icon={CalendarClock} className="h-full" />
            </Link>
          </div>
        </section>

        {/* Getting started checklist */}
        <section aria-label="Getting started">
          <AccountSectionHeading title="Getting started" description="Three quick steps to make RumahIQ work for you." />
          <div className="rounded-lg border bg-card shadow-sm">
            {checklist.map((item, i) => (
              <div
                key={item.label}
                className={`flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between ${
                  i > 0 ? "border-t" : ""
                }`}
              >
                <div className="flex items-start gap-3">
                  {item.done ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-bronze" aria-label="Completed" />
                  ) : (
                    <Circle className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground/50" aria-label="Not done yet" />
                  )}
                  <div>
                    <p className={`text-sm font-medium ${item.done ? "text-muted-foreground" : "text-foreground"}`}>
                      {item.label}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{item.description}</p>
                  </div>
                </div>
                <Link
                  href={item.href}
                  className="inline-flex items-center gap-1 text-sm font-medium text-bronze-dark hover:underline sm:ml-4 sm:shrink-0"
                >
                  {item.cta} <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ))}
          </div>
        </section>

        {/* Recent saved properties */}
        {recentSaved.length > 0 && (
          <section aria-label="Recently saved properties">
            <AccountSectionHeading
              title="Recently saved"
              description="Your latest shortlisted listings."
              action={
                <Button asChild variant="outline" size="sm">
                  <Link href="/account/saved-properties">View all ({savedProperties})</Link>
                </Button>
              }
            />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {recentSaved.map((s) => {
                const p = s.property;
                return (
                  <PropertyCard
                    key={s.id}
                    property={{
                      id: p.id,
                      slug: p.slug,
                      title: p.title,
                      price: p.price,
                      originalPrice: p.originalPrice,
                      psf: p.builtUp > 0 ? Math.round(p.price / p.builtUp) : null,
                      listingType: p.listingType,
                      propertyType: p.propertyType,
                      tenure: p.tenure,
                      bedrooms: p.bedrooms,
                      bathrooms: p.bathrooms,
                      carParks: p.carParks,
                      builtUp: p.builtUp,
                      address: p.address,
                      images: p.images || "[]",
                      featured: p.featured,
                      verification: p.verification,
                      status: p.status,
                      areaName: p.area?.name ?? null,
                      projectName: null,
                    }}
                  />
                );
              })}
            </div>
          </section>
        )}

        {/* Profile form (client island) */}
        <ProfileForm />
      </div>
    </>
  );
}
