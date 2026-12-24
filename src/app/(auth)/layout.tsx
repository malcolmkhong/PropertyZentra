/**
 * [INPUT]: depends on Next.js Link, Logo and the ph-no-capture replay block class
 * [OUTPUT]: exports AuthLayout, the split-screen login/register shell excluded from session replay
 * [POS]: auth route-group boundary; wraps login, register and auth error pages
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import Link from "next/link";
import { Logo } from "@/components/layout/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="ph-no-capture grid min-h-screen lg:grid-cols-[1fr_1.1fr]">
      {/* brand panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-charcoal p-10 text-white lg:flex">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.16]"
          style={{
            backgroundImage:
              "radial-gradient(circle at 20% 30%, #A88B63 0, transparent 40%), radial-gradient(circle at 80% 70%, #A88B63 0, transparent 45%)",
          }}
        />
        <div className="relative"><Logo dark /></div>
        <div className="relative max-w-md">
          <h2 className="font-serif text-3xl font-semibold leading-snug">
            Research before you buy.<br />That is the whole point.
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-white/65">
            PropertyZentra brings together subsale listings, transacted-price intelligence, area research and financing tools — so every Malaysian property decision starts with evidence.
          </p>
          <div className="mt-8 grid grid-cols-3 gap-4">
            {[
              ["16", "researched areas"],
              ["54+", "live listings"],
              ["1,200+", "market data points"],
            ].map(([v, l]) => (
              <div key={l} className="rounded-lg border border-white/10 bg-white/5 p-3">
                <p className="font-serif text-xl font-semibold text-bronze-light">{v}</p>
                <p className="mt-0.5 text-[11px] leading-tight text-white/60">{l}</p>
              </div>
            ))}
          </div>
        </div>
        <p className="relative text-xs text-white/40">© {new Date().getFullYear()} PropertyZentra · Kuala Lumpur, Malaysia</p>
      </div>

      {/* form panel */}
      <div className="flex flex-col">
        <div className="flex items-center justify-between border-b bg-card p-4 lg:hidden">
          <Logo />
          <Link href="/" className="text-sm text-muted-foreground hover:text-foreground">Back to site</Link>
        </div>
        <div className="flex flex-1 items-center justify-center bg-background p-6 lg:p-10">
          <div className="w-full max-w-md">{children}</div>
        </div>
      </div>
    </div>
  );
}
