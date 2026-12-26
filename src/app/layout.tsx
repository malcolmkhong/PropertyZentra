/**
 * [INPUT]: depends on Next.js fonts, global styles, auth provider, lazy AI dock loader, analytics consent bridge, NEXT_PUBLIC_APP_URL and BETTER_AUTH_IDENTIFY_URL server env
 * [OUTPUT]: provides the root application layout and public Sentinel identify URL metadata for every route
 * [POS]: app root shell; forces dynamic rendering so builds never query runtime data and mounts only the lightweight dock loader and consent bridge
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { Geist, Source_Serif_4 } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider } from "@/components/layout/auth-provider";
import { AnalyticsConsent } from "@/components/layout/analytics-consent";
import { AiDockLoader } from "@/components/chat/ai-dock-loader";
import { SpeedInsights } from "@vercel/speed-insights/next";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const sourceSerif = Source_Serif_4({
  variable: "--font-serif",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"),
  title: {
    default: "PropertyZentra — Malaysian Subsale Property Intelligence",
    template: "%s | PropertyZentra",
  },
  description:
    "Discover subsale properties across Malaysia with transacted-price intelligence, area guides, home loan tools and market analytics.",
  keywords: [
    "subsale property Malaysia",
    "Klang Valley property",
    "property market Malaysia",
    "NAPIC transactions",
    "home loan Malaysia",
    "condominium subsale",
  ],
  authors: [{ name: "PropertyZentra" }],
  other: {
    "better-auth-identify-url": process.env.BETTER_AUTH_IDENTIFY_URL?.trim() || "",
  },
  openGraph: {
    title: "PropertyZentra — Malaysian Subsale Property Intelligence",
    description: "Subsale listings, area guides, market analytics and financing tools for Malaysian property buyers.",
    type: "website",
    siteName: "PropertyZentra",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${sourceSerif.variable} antialiased bg-background text-foreground`}
      >
        <AuthProvider>
          {children}
          <AiDockLoader />
          <AnalyticsConsent />
        </AuthProvider>
        <Toaster position="top-right" richColors />
        <SpeedInsights />
      </body>
    </html>
  );
}
