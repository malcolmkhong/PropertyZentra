import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { AccountCreditsClient } from "./_components/account-credits-client";

export const metadata: Metadata = {
  title: "AI Credits",
  description: "Your AI credit balance, top-up packages and usage history.",
};
export const dynamic = "force-dynamic";

export default function AccountCreditsPage() {
  return (
    <div>
      <PageHeader
        title="AI Credits"
        description="Your balance for the AI assistant, top-up packages and credit history."
        crumbs={[{ label: "My Account", href: "/account" }, { label: "AI Credits" }]}
      />
      <div className="mt-6">
        <Suspense fallback={<div className="py-16 text-center text-sm text-muted-foreground">Loading credits...</div>}>
          <AccountCreditsClient />
        </Suspense>
      </div>
    </div>
  );
}
