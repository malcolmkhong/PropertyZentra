/**
 * [INPUT]: depends on Next.js Link/Metadata, buttonVariants from @/components/ui/button, and Better Auth OAuth error query values
 * [OUTPUT]: exports the /auth/error page for failed Google OAuth and other Better Auth error redirects
 * [POS]: OAuth failure boundary inside src/app/(auth); shares the auth layout with login and registration pages
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { AlertCircle } from "lucide-react";

export const metadata: Metadata = {
  title: "Sign-in error",
  description: "PropertyZentra could not complete sign-in. Try again or use another sign-in method.",
};

type SearchParams = Promise<{
  error?: string | string[];
  error_description?: string | string[];
}>;

function value(input: string | string[] | undefined): string | null {
  const text = Array.isArray(input) ? input[0] : input;
  return text?.trim() || null;
}

const ERROR_MESSAGES: Record<string, string> = {
  AccessDenied: "Access was denied. Check your Google account permission and try again.",
  OAuthAccountNotLinked: "This email already uses another sign-in method. Use that method or contact support.",
  Configuration: "Sign-in is not configured correctly. Contact support.",
  Verification: "The sign-in link is invalid or expired. Try again.",
};

export default async function AuthErrorPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const code = value(params.error);
  const description = value(params.error_description);
  const message = code
    ? (ERROR_MESSAGES[code] ?? "Sign-in did not complete. Please try again.")
    : "Sign-in did not complete. Please try again.";

  return (
    <div className="rounded-lg border bg-card p-6 shadow-sm sm:p-8">
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
        <div>
          <h1 className="font-serif text-2xl font-semibold">Sign-in unfinished</h1>
          <p className="mt-2 text-sm text-muted-foreground">{message}</p>
          {description && (
            <p className="mt-2 break-words text-xs text-muted-foreground">Details: {description}</p>
          )}
          {code && <p className="mt-2 text-xs text-muted-foreground">Code: {code}</p>}
        </div>
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link className={buttonVariants()} href="/login">
          Back to sign in
        </Link>
        <Link className={buttonVariants({ variant: "outline" })} href="/">
          Back to site
        </Link>
      </div>
    </div>
  );
}
