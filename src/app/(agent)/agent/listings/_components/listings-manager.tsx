"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatRM, labelize } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Building2,
  Eye,
  Inbox,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  CalendarClock,
} from "lucide-react";

type Listing = {
  id: string;
  slug: string;
  title: string;
  price: number;
  listingType: string;
  propertyType: string;
  status: string;
  verification: string;
  reviewNote: string | null;
  viewCount: number;
  postedAt: Date;
  images: string;
  area: { name: string } | null;
  _count: { inquiries: number; appointments: number };
};

const STATUS_BADGE: Record<string, string> = {
  ACTIVE: "border-emerald-200 bg-emerald-50 text-emerald-800",
  PENDING: "border-bronze-light bg-bronze-100 text-bronze-dark",
  SOLD: "border-transparent bg-charcoal text-white",
  RENTED: "border-transparent bg-charcoal-light text-white",
  INACTIVE: "border-transparent bg-muted text-muted-foreground",
  REJECTED: "border-destructive/40 bg-destructive/10 text-destructive",
};

const TABS = ["ALL", "ACTIVE", "PENDING", "REJECTED", "INACTIVE", "SOLD", "RENTED"] as const;

export function ListingsManager({ listings }: { listings: Listing[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<(typeof TABS)[number]>("ALL");
  const [q, setQ] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Listing | null>(null);
  const [pending, startTransition] = useTransition();

  const filtered = useMemo(() => {
    return listings.filter((l) => {
      if (tab !== "ALL" && l.status !== tab) return false;
      if (q) {
        const needle = q.toLowerCase();
        const hay = `${l.title} ${l.area?.name ?? ""}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [listings, tab, q]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { ALL: listings.length };
    for (const l of listings) c[l.status] = (c[l.status] ?? 0) + 1;
    return c;
  }, [listings]);

  async function setStatus(listing: Listing, status: string) {
    const res = await fetch(`/api/agent/listings/${listing.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      toast.error(data?.error || "Could not update the listing.");
      return;
    }
    toast.success(`Listing marked ${labelize(status).toLowerCase()}`);
    startTransition(() => router.refresh());
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    const res = await fetch(`/api/agent/listings/${deleteTarget.id}`, { method: "DELETE" });
    const data = await res.json().catch(() => null);
    setDeleteTarget(null);
    if (!res.ok) {
      toast.error(data?.error || "Could not delete the listing.");
      return;
    }
    toast.success("Listing deleted");
    startTransition(() => router.refresh());
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-serif text-xl font-semibold tracking-tight">My Listings</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            New and edited submissions are reviewed by administrators before going live.
          </p>
        </div>
        <Button asChild className="bg-bronze text-white hover:bg-bronze-dark">
          <Link href="/agent/listings/new">
            <Plus className="mr-1.5 h-4 w-4" /> New listing
          </Link>
        </Button>
      </div>

      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter listings by status">
          {TABS.map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                tab === t ? "border-charcoal bg-charcoal text-white" : "border-border bg-card text-muted-foreground hover:bg-muted"
              }`}
            >
              {t === "ALL" ? "All" : labelize(t)} ({counts[t] ?? 0})
            </button>
          ))}
        </div>
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search title or area…"
          className="max-w-xs"
          aria-label="Search listings"
        />
      </div>

      <div className="overflow-hidden rounded-lg border bg-card">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
            <Building2 className="h-10 w-10 text-muted-foreground/40" />
            <div>
              <p className="font-medium">No listings here yet</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {listings.length === 0 ? "Create your first listing to start receiving leads." : "Try a different filter."}
              </p>
            </div>
            {listings.length === 0 && (
              <Button asChild className="mt-1 bg-bronze text-white hover:bg-bronze-dark">
                <Link href="/agent/listings/new">
                  <Plus className="mr-1.5 h-4 w-4" /> New listing
                </Link>
              </Button>
            )}
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Listing</TableHead>
                <TableHead className="hidden md:table-cell">Price</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden sm:table-cell">Leads</TableHead>
                <TableHead className="hidden lg:table-cell">Views</TableHead>
                <TableHead className="w-10"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className={pending ? "opacity-60" : undefined}>
              {filtered.map((l) => {
                let cover: string | undefined;
                try {
                  const images: string[] = JSON.parse(l.images || "[]");
                  cover = images[0];
                } catch {
                  cover = undefined;
                }
                return (
                  <TableRow key={l.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <div className="hidden h-11 w-16 shrink-0 overflow-hidden rounded-md bg-muted sm:block">
                          {cover ? (
                            <img src={cover} alt="" className="h-full w-full object-cover" loading="lazy" />
                          ) : (
                            <div className="flex h-full items-center justify-center text-muted-foreground/40">
                              <Building2 className="h-4 w-4" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <Link
                            href={`/property/${l.slug}`}
                            target="_blank"
                            className="block max-w-[280px] truncate text-sm font-medium hover:underline"
                            title={l.title}
                          >
                            {l.title}
                          </Link>
                          <p className="text-xs text-muted-foreground">
                            {labelize(l.listingType)} · {l.area?.name ?? labelize(l.propertyType)}
                          </p>
                          {l.status === "REJECTED" && l.reviewNote && (
                            <p className="mt-0.5 max-w-[280px] truncate text-xs text-destructive" title={l.reviewNote}>
                              {l.reviewNote}
                            </p>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap md:table-cell">
                      <p className="text-sm font-medium">{formatRM(l.price)}</p>
                      <p className="text-[10px] text-muted-foreground">{l.listingType === "SALE" ? "asking" : "per month"}</p>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={`text-[10px] ${STATUS_BADGE[l.status] ?? ""}`}>
                        {labelize(l.status)}
                      </Badge>
                      {l.status === "PENDING" && (
                        <p className="mt-0.5 text-[10px] text-muted-foreground">in review</p>
                      )}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <Inbox className="h-3.5 w-3.5" /> {l._count.inquiries}
                      </span>
                      <span className="ml-3 inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <CalendarClock className="h-3.5 w-3.5" /> {l._count.appointments}
                      </span>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <Eye className="h-3.5 w-3.5" /> {l.viewCount.toLocaleString()}
                      </span>
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={`Actions for ${l.title}`}>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                          <DropdownMenuLabel>{labelize(l.status)}</DropdownMenuLabel>
                          <DropdownMenuItem asChild>
                            <Link href={`/agent/listings/${l.id}/edit`}>
                              <Pencil className="mr-2 h-4 w-4" /> Edit listing
                            </Link>
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          {l.status === "ACTIVE" && (
                            <DropdownMenuItem onClick={() => setStatus(l, "INACTIVE")}>Deactivate</DropdownMenuItem>
                          )}
                          {l.status === "INACTIVE" && (
                            <DropdownMenuItem onClick={() => setStatus(l, "ACTIVE")}>Reactivate</DropdownMenuItem>
                          )}
                          {(l.status === "ACTIVE" || l.status === "INACTIVE") &&
                            (l.listingType === "SALE" ? (
                              <DropdownMenuItem onClick={() => setStatus(l, "SOLD")}>Mark as sold</DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem onClick={() => setStatus(l, "RENTED")}>Mark as rented</DropdownMenuItem>
                            ))}
                          {(l.status === "PENDING" || l.status === "REJECTED") && (
                            <DropdownMenuItem onClick={() => setStatus(l, "INACTIVE")}>Withdraw</DropdownMenuItem>
                          )}
                          {["PENDING", "REJECTED", "INACTIVE"].includes(l.status) && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => setDeleteTarget(l)}
                                className="text-destructive focus:text-destructive"
                              >
                                <Trash2 className="mr-2 h-4 w-4" /> Delete
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </div>

      <AlertDialog open={deleteTarget != null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this listing?</AlertDialogTitle>
            <AlertDialogDescription>
              &ldquo;{deleteTarget?.title}&rdquo; will be permanently removed. Listings with customer enquiries cannot be
              deleted — deactivate them instead to keep the communication history.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-white hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
