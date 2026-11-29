import { db } from "@/lib/db";
import { resolveMapStyle, type ResolvedMapStyle } from "@/lib/map-providers";
import { MapStyleProvider } from "@/components/map/map-style-context";
import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";

export const dynamic = "force-dynamic";

/**
 * Resolves the admin-selected map provider (Settings → Maps) once per request
 * and supplies it to every MapView rendered on public pages. A database
 * problem must never take the whole site down, so any failure falls back to
 * the default style.
 */
async function getResolvedMapStyle(): Promise<ResolvedMapStyle | null> {
  try {
    const rows = await db.setting.findMany({
      where: { key: { in: ["mapProvider", "mapProviderApiKey", "mapCustomStyleUrl"] } },
      select: { key: true, value: true },
    });
    const value = (key: string) => rows.find((r) => r.key === key)?.value ?? "";
    return resolveMapStyle(value("mapProvider"), value("mapProviderApiKey"), value("mapCustomStyleUrl"));
  } catch {
    return null;
  }
}

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const mapStyle = await getResolvedMapStyle();

  return (
    <MapStyleProvider value={mapStyle}>
      <div className="flex min-h-screen flex-col">
        <SiteHeader />
        <main className="flex-1">{children}</main>
        <SiteFooter />
      </div>
    </MapStyleProvider>
  );
}
