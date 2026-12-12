/** Full-width similar listings band below the property detail main grid. */
import { SimilarProperties } from "./similar-properties";

export async function SimilarSection({
  areaId,
  propertyType,
  excludeId,
}: {
  areaId: string | null;
  propertyType: string;
  excludeId: string;
}) {
  return (
    <section aria-labelledby="similar" className="mt-10">
      <h2 id="similar" className="text-xl font-semibold tracking-tight sm:text-2xl">
        Similar properties
      </h2>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Other active listings in the same area and property type.
      </p>
      <div className="mt-6">
        <SimilarProperties areaId={areaId} propertyType={propertyType} excludeId={excludeId} />
      </div>
    </section>
  );
}
