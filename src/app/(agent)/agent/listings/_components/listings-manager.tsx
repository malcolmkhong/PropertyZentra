"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { formatRM, labelize, parseList } from "@/lib/core/format";
import { apiErrorMessage, apiJson } from "@/lib/core/api-client";
import { AGENT_LISTING_STATUS_BADGE } from "@/lib/core/status-badges";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { StatusTabs } from "@/components/shared/status-tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

const TABS = ["ALL", "ACTIVE", "PENDING", "REJECTED", "INACTIVE", "SOLD", "RENTED"] as const;

export function ListingsManager({ listings }: { listings: Listing[] }) {
  const router = useRouter();
  const [tab, setTab] = useState<(typeof TABS)[number]>("ALL");
  const [search, setSearch] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Listing | null>(null);
  const [pending, startTransition] = useTransition();

  const filtered = useMemo(() => {
    return listings.filter((listing) => {
      if (tab !== "ALL" && listing.status !== tab) return false;
      if (search) {
        const searchedText = `${listing.title} ${listing.area?.name ?? ""}`.toLowerCase();
        if (!searchedText.includes(search.toLowerCase())) return false;
      }
      return true;
    });
  }, [listings, tab, search]);

  const counts = useMemo(() => {
    const countByStatus: Record<string, number> = { ALL: listings.length };
    for (const listing of listings) countByStatus[listing.status] = (countByStatus[listing.status] ?? 0) + 1;
    return countByStatus;
  }, [listings]);

  async function setStatus(listing: Listing, status: string) {
    try {
      await apiJson(`/api/agent/listings/${listing.id}`, { method: "PATCH", body: JSON.stringify({ status }) }, "Could not update the listing.");
    } catch (error) {
      toast.error(apiErrorMessage(error, "Could not update the listing."));
      return;
    }
    toast.success(`Listing marked ${labelize(status).toLowerCase()}`);
    startTransition(() => router.refresh());
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      await apiJson(`/api/agent/listings/${deleteTarget.id}`, { method: "DELETE" }, "Could not delete the listing.");
    } catch (error) {
      toast.error(apiErrorMessage(error, "Could not delete the listing."));
      return;
    } finally {
      setDeleteTarget(null);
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
        <StatusTabs tabs={TABS} active={tab} onSelect={setTab} counts={counts} ariaLabel="Filter listings by status" />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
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
              {filtered.map((listing) => {
                const cover = parseList<string>(listing.images)[0];
                return (
                  <TableRow key={listing.id}>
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
                            href={`/property/${listing.slug}`}
                            target="_blank"
                            className="block max-w-[280px] truncate text-sm font-medium hover:underline"
                            title={listing.title}
                          >
                            {listing.title}
                          </Link>
                          <p className="text-xs text-muted-foreground">
                            {labelize(listing.listingType)} · {listing.area?.name ?? labelize(listing.propertyType)}
                          </p>
                          {listing.status === "REJECTED" && listing.reviewNote && (
                            <p className="mt-0.5 max-w-[280px] truncate text-xs text-destructive" title={listing.reviewNote}>
                              {listing.reviewNote}
                            </p>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap md:table-cell">
                      <p className="text-sm font-medium">{formatRM(listing.price)}</p>
                      <p className="text-[10px] text-muted-foreground">{listing.listingType === "SALE" ? "asking" : "per month"}</p>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={`text-[10px] ${AGENT_LISTING_STATUS_BADGE[listing.status] ?? ""}`}>
                        {labelize(listing.status)}
                      </Badge>
                      {listing.status === "PENDING" && (
                        <p className="mt-0.5 text-[10px] text-muted-foreground">in review</p>
                      )}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <Inbox className="h-3.5 w-3.5" /> {listing._count.inquiries}
                      </span>
                      <span className="ml-3 inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <CalendarClock className="h-3.5 w-3.5" /> {listing._count.appointments}
                      </span>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <Eye className="h-3.5 w-3.5" /> {listing.viewCount.toLocaleString()}
                      </span>
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={`Actions for ${listing.title}`}>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                          <DropdownMenuLabel>{labelize(listing.status)}</DropdownMenuLabel>
                          <DropdownMenuItem asChild>
                            <Link href={`/agent/listings/${listing.id}/edit`}>
                              <Pencil className="mr-2 h-4 w-4" /> Edit listing
                            </Link>
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          {listing.status === "ACTIVE" && (
                            <DropdownMenuItem onClick={() => setStatus(listing, "INACTIVE")}>Deactivate</DropdownMenuItem>
                          )}
                          {listing.status === "INACTIVE" && (
                            <DropdownMenuItem onClick={() => setStatus(listing, "ACTIVE")}>Reactivate</DropdownMenuItem>
                          )}
                          {(listing.status === "ACTIVE" || listing.status === "INACTIVE") &&
                            (listing.listingType === "SALE" ? (
                              <DropdownMenuItem onClick={() => setStatus(listing, "SOLD")}>Mark as sold</DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem onClick={() => setStatus(listing, "RENTED")}>Mark as rented</DropdownMenuItem>
                            ))}
                          {(listing.status === "SOLD" || listing.status === "RENTED") && (
                            <DropdownMenuItem onClick={() => setStatus(listing, "ACTIVE")}>Mark as active again</DropdownMenuItem>
                          )}
                          {listing.status === "PENDING" && (
                            <DropdownMenuItem onClick={() => setStatus(listing, "INACTIVE")}>Withdraw</DropdownMenuItem>
                          )}
                          {["PENDING", "REJECTED", "INACTIVE"].includes(listing.status) && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => setDeleteTarget(listing)}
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

      <ConfirmDialog
        open={deleteTarget != null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete this listing?"
        description={
          <>
            &ldquo;{deleteTarget?.title}&rdquo; will be permanently removed. Listings with customer enquiries cannot be
            deleted — deactivate them instead to keep the communication history.
          </>
        }
        onConfirm={handleDelete}
      />
    </div>
  );
}
