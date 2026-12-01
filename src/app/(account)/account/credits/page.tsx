import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountCreditsClient } from "./_components/account-credits-client";

export const metadata: Metadata = {
  title: "AI Credits",
  description: "Your AI credit balance, top-up packages and usage history.",
};
export const dynamic = "force-dynamic";

export default function AccountCreditsPage() {
  return (
    <Suspense fallback={<div className="py-16 text-center text-sm text-muted-foreground">Loading credits...</div>}>
      <AccountCreditsClient />
    </Suspense>
  );
}
