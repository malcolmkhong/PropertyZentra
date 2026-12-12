import {
  Bath,
  BedDouble,
  Building2,
  Car,
  Compass,
  DoorOpen,
  Hammer,
  Hash,
  LandPlot,
  Layers,
  Receipt,
  Ruler,
  ScrollText,
  Sofa,
} from "lucide-react";
import { formatRM, formatSqft, labelize, TENURE_LABELS } from "@/lib/core/format";

type Fact = { icon: React.ComponentType<{ className?: string }>; label: string; value: string };

/** Key facts grid — null/absent facts are skipped. */
export function KeyFacts({
  bedrooms,
  bathrooms,
  carParks,
  builtUp,
  landArea,
  floor,
  totalFloors,
  tenure,
  furnish,
  condition,
  occupancy,
  facing,
  maintenanceFee,
  propertyType,
  referenceId,
}: {
  bedrooms: number;
  bathrooms: number;
  carParks: number;
  builtUp: number;
  landArea?: number | null;
  floor?: number | null;
  totalFloors?: number | null;
  tenure: string;
  furnish?: string | null;
  condition?: string | null;
  occupancy?: string | null;
  facing?: string | null;
  maintenanceFee?: number | null;
  propertyType: string;
  referenceId: string;
}) {
  const facts: Fact[] = [
    { icon: BedDouble, label: "Bedrooms", value: String(bedrooms) },
    { icon: Bath, label: "Bathrooms", value: String(bathrooms) },
    { icon: Car, label: "Car parks", value: String(carParks) },
    { icon: Ruler, label: "Built-up", value: formatSqft(builtUp) },
    ...(landArea ? [{ icon: LandPlot, label: "Land area", value: formatSqft(landArea) }] : []),
    ...(floor != null
      ? [{ icon: Layers, label: "Floor", value: totalFloors ? `Level ${floor} of ${totalFloors}` : `Level ${floor}` }]
      : []),
    { icon: ScrollText, label: "Tenure", value: TENURE_LABELS[tenure] ?? labelize(tenure) },
    ...(furnish ? [{ icon: Sofa, label: "Furnishing", value: labelize(furnish) }] : []),
    ...(condition ? [{ icon: Hammer, label: "Condition", value: labelize(condition) }] : []),
    ...(occupancy ? [{ icon: DoorOpen, label: "Occupancy", value: labelize(occupancy) }] : []),
    ...(facing ? [{ icon: Compass, label: "Facing", value: labelize(facing) }] : []),
    ...(maintenanceFee
      ? [{ icon: Receipt, label: "Maintenance fee", value: `${formatRM(maintenanceFee)}/month` }]
      : []),
    { icon: Building2, label: "Property type", value: labelize(propertyType) },
    { icon: Hash, label: "Listing ref", value: referenceId.slice(0, 8).toUpperCase() },
  ];

  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border shadow-sm sm:grid-cols-4">
      {facts.map((fact) => (
        <div key={fact.label} className="bg-card p-4">
          <fact.icon className="h-4 w-4 text-bronze-dark" aria-hidden />
          <p className="mt-2.5 text-xs text-muted-foreground">{fact.label}</p>
          <p className="mt-0.5 text-sm font-medium leading-snug text-foreground">{fact.value}</p>
        </div>
      ))}
    </div>
  );
}
