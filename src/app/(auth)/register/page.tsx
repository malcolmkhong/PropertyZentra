import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { isGoogleAuthEnabled } from "@/lib/auth/server/auth-google";
import { RegisterForm } from "./_components/register-form";

export const metadata: Metadata = {
  title: "Create Account",
  description:
    "Create a free PropertyZentra account to save listings, searches and price alerts, and track the Malaysian subsale market.",
};

export default function RegisterPage() {
  return (
    <div className="flex flex-col gap-4">
      <Suspense
        fallback={
          <div className="rounded-lg border bg-card p-6 shadow-sm sm:p-8">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="mt-2 h-4 w-72" />
            <Skeleton className="mt-6 h-10 w-full" />
            <Skeleton className="mt-4 h-10 w-full" />
            <Skeleton className="mt-4 h-10 w-full" />
            <Skeleton className="mt-6 h-11 w-full" />
          </div>
        }
      >
        <RegisterForm googleEnabled={isGoogleAuthEnabled()} />
      </Suspense>
      <p className="text-center text-sm text-muted-foreground">
        Public browsing needs no account —{" "}
        <Link href="/" className="font-medium text-foreground underline-offset-4 hover:underline">
          back to site
        </Link>
      </p>
    </div>
  );
}
