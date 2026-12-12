/** Property detail title block: closed-listing banner, status badges, title, address and price line. */
import type { Property } from "@prisma/client";
import { BadgeCheck, Info, MapPin, ShieldAlert, ShieldCheck, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatPsf, formatRM, formatDate } from "@/lib/core/format";

export type PropertyHeaderData = Pick<
  Property,
  | "title"
  | "address"
  | "postcode"
  | "city"
  | "state"
  | "price"
  | "originalPrice"
  | "featured"
  | "verification"
  | "updatedAt"
>;

export function PropertyHeader({
  property,
  closedBanner,
  isRent,
  isPriceReduced,
  psf,
}: {
  property: PropertyHeaderData;
  closedBanner: string | null;
  isRent: boolean;
  isPriceReduced: boolean;
  psf: number | null;
}) {
  return (
    <div>
      {closedBanner && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-bronze-100 bg-bronze-50 px-4 py-3 text-sm font-medium text-bronze-dark">
          <Info className="h-4 w-4 shrink-0" aria-hidden />
          {closedBanner}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge className={isRent ? "bg-charcoal text-white" : "bg-bronze text-white hover:bg-bronze"}>
          {isRent ? "For Rent" : "For Sale"}
        </Badge>
        {property.featured && (
          <Badge variant="outline" className="gap-1 border-bronze-100 bg-bronze-50 text-bronze-dark">
            <Sparkles className="h-3 w-3" aria-hidden />
            Featured
          </Badge>
        )}
        {property.verification === "VERIFIED" && (
          <Badge variant="outline" className="gap-1 border-bronze-100 bg-bronze-50 text-bronze-dark">
            <BadgeCheck className="h-3 w-3" aria-hidden />
            Verified listing
          </Badge>
        )}
        {property.verification === "AGENT_SUBMITTED" && (
          <Badge variant="outline" className="gap-1 text-muted-foreground">
            <ShieldCheck className="h-3 w-3" aria-hidden />
            Agent-submitted
          </Badge>
        )}
        {property.verification === "UNVERIFIED" && (
          <Badge variant="outline" className="gap-1 text-muted-foreground">
            <ShieldAlert className="h-3 w-3" aria-hidden />
            Unverified listing
          </Badge>
        )}
      </div>

      <h1 className="mt-3 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
        {property.title}
      </h1>
      <p className="mt-1.5 flex items-center gap-1.5 text-sm text-muted-foreground">
        <MapPin className="h-4 w-4 shrink-0" aria-hidden />
        {property.address}
        {property.postcode ? `, ${property.postcode}` : ""}
        {property.city ? `, ${property.city}` : ""}
        {property.state ? `, ${property.state}` : ""}
      </p>

      <div className="mt-4 flex flex-wrap items-end gap-x-3 gap-y-1.5">
        <span className="font-serif text-3xl font-semibold tracking-tight text-foreground">
          {formatRM(property.price)}
          {isRent && <span className="text-base font-normal text-muted-foreground"> /month</span>}
        </span>
        {isPriceReduced && <Badge className="bg-emerald-700 text-white hover:bg-emerald-700">Reduced</Badge>}
        {isPriceReduced && property.originalPrice != null && (
          <span className="text-sm text-muted-foreground line-through">
            {formatRM(property.originalPrice)}
          </span>
        )}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {psf != null ? `${formatPsf(psf)} · ` : ""}Last updated {formatDate(property.updatedAt)}
      </p>
    </div>
  );
}
