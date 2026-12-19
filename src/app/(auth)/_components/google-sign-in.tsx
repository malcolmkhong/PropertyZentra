"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth/client";
import { AlertCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/hooks/use-hydrated";
import { LOGIN_ERROR_CODES, type LoginMethodKey } from "@/lib/auth/permissions";

/** `/login?error=` codes (ours + Better Auth OAuth callbacks) → user-facing text. */
const GOOGLE_ERRORS: Record<string, string> = {
  [LOGIN_ERROR_CODES.googleUnverified]: "Your Google account's email address is not verified. Verify it with Google, or use email instead.",
  [LOGIN_ERROR_CODES.suspended]: "This account has been suspended. Contact support if you think this is a mistake.",
  ACCOUNT_SUSPENDED: "This account has been suspended. Contact support if you think this is a mistake.",
  AccessDenied: "Google sign-in was not allowed for this account.",
};
const GOOGLE_ERROR_FALLBACK = "Google sign-in did not complete. Please try again.";

/** After the OAuth round-trip, /login/continue applies the portal/role rules and redirects. */
export function googleContinueUrl(portal: LoginMethodKey, callbackUrl?: string | null): string {
  const params = new URLSearchParams({ portal });
  if (callbackUrl) params.set("callbackUrl", callbackUrl);
  return `/login/continue?${params.toString()}`;
}

type Props = {
  /** False when GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are unset: renders `children` exactly as before. */
  enabled: boolean;
  label: string;
  callbackUrl: string;
  /** `error` search param from a failed Google round-trip. */
  error?: string | null;
  /** The email form, revealed by the low-key "Use email instead" link. */
  children: React.ReactNode;
};

/** Google as the primary action, with the email form kept behind a small link. */
export function GoogleSignInGate({ enabled, label, callbackUrl, error, children }: Props) {
  const hydrated = useHydrated();
  const [redirecting, setRedirecting] = useState(false);
  const [showEmail, setShowEmail] = useState(false);

  if (!enabled) return <>{children}</>;

  const busy = !hydrated || redirecting;
  const message = error ? (GOOGLE_ERRORS[error] ?? GOOGLE_ERROR_FALLBACK) : null;

  const start = () => {
    setRedirecting(true);
    // Full-page OAuth redirect; Better Auth returns to the error callback on failure.
    void authClient.signIn.social({ provider: "google", callbackURL: callbackUrl }).catch(() => setRedirecting(false));
  };

  return (
    <>
      <div className="mt-6 space-y-3">
        <Button type="button" data-google-signin className="h-11 w-full" disabled={busy} onClick={start}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleMark />}
          {label}
        </Button>
        {message && (
          <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2.5" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
            <p className="text-sm text-destructive">{message}</p>
          </div>
        )}
        {!showEmail && (
          <p className="text-center">
            <button
              type="button"
              onClick={() => setShowEmail(true)}
              className="text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
            >
              Use email instead
            </button>
          </p>
        )}
      </div>
      {showEmail && (
        <>
          <div className="mt-6 flex items-center gap-3 text-[11px] uppercase tracking-wide text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            or use email
            <span className="h-px flex-1 bg-border" />
          </div>
          {children}
        </>
      )}
    </>
  );
}

/** Google "G" mark (brand colours), sized for buttons. */
function GoogleMark() {
  return (
    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white">
      <svg viewBox="0 0 48 48" className="h-3.5 w-3.5" aria-hidden="true">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
    </span>
  );
}
