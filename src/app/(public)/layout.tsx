/**
 * [INPUT]: depends on MapStyleProvider, SiteHeader and SiteFooter
 * [OUTPUT]: provides the public layout shell with no database work on the render path
 * [POS]: public route-group boundary; map settings load through the cached /api/map/style endpoint instead of blocking the shell
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { MapStyleProvider } from "@/components/map/map-style-context";
import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";

export const dynamic = "force-dynamic";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <MapStyleProvider>
      <div className="flex min-h-screen flex-col">
        <SiteHeader />
        <main className="flex-1">{children}</main>
        <SiteFooter />
      </div>
    </MapStyleProvider>
  );
}
