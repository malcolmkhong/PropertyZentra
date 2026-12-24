/**
 * [INPUT]: depends on Better Auth client, validation helpers and the client analytics gateway
 * [OUTPUT]: exports RegisterForm with email sign-up, validation and consent-gated sign-up event
 * [POS]: registration page client island; creates the account and sends the user to account onboarding
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";
import { toast } from "sonner";
import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { useHydrated } from "@/hooks/use-hydrated";
import { captureClientEvent } from "@/lib/analytics/client";
import { cn } from "@/lib/core/utils";
import { GoogleSignInGate, googleContinueUrl } from "../../_components/google-sign-in";

type Errors = { name?: string; email?: string; password?: string; confirm?: string; form?: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function RegisterForm({ googleEnabled }: { googleEnabled: boolean }) {
  const router = useRouter();
  const hydrated = useHydrated();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [phone, setPhone] = useState("");
  const [newsletter, setNewsletter] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [loading, setLoading] = useState(false);

  const validate = (): boolean => {
    const fieldErrors: Errors = {};
    if (name.trim().length < 2) fieldErrors.name = "Please enter your full name (at least 2 characters).";
    if (!email.trim()) fieldErrors.email = "Email is required.";
    else if (!EMAIL_RE.test(email.trim())) fieldErrors.email = "Please enter a valid email address.";
    if (!password) fieldErrors.password = "Password is required.";
    else if (password.length < 8) fieldErrors.password = "Password must be at least 8 characters.";
    if (!confirm) fieldErrors.confirm = "Please confirm your password.";
    else if (confirm !== password) fieldErrors.confirm = "Passwords do not match.";
    setErrors(fieldErrors);
    return Object.keys(fieldErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    if (!validate()) return;
    setLoading(true);
    try {
      // Better Auth owns account creation, password hashing, session setup and Sentinel checks.
      const result = await authClient.signUp.email({
        name: name.trim(),
        email: email.trim(),
        password,
        newsletter,
        ...(phone.trim() ? { phone: phone.trim() } : {}),
      });
      if (result.error) {
        const error = result.error as { code?: string; status?: number; message?: string };
        if (
          error.code === "USER_ALREADY_EXISTS" ||
          error.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" ||
          error.status === 422
        ) {
          const message = "An account with this email already exists. Try signing in instead.";
          setErrors({ email: message, form: message });
          toast.error(message);
          return;
        }
        const message = error.message || "Could not create your account. Please try again.";
        if (/password/i.test(message)) setErrors({ password: message, form: message });
        else if (/name/i.test(message)) setErrors({ name: message, form: message });
        else if (/email/i.test(message)) setErrors({ email: message, form: message });
        else setErrors({ form: message });
        toast.error(message);
        return;
      }

      void captureClientEvent("user_signed_up", { method: "email", newsletter_opt_in: newsletter });
      toast.success("Account created", { description: "Welcome to PropertyZentra." });
      router.push("/account?welcome=1");
      router.refresh();
    } catch {
      const message = "Network error — please check your connection and try again.";
      setErrors({ form: message });
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-lg border bg-card p-6 shadow-sm sm:p-8">
      <h1 className="font-serif text-2xl font-semibold tracking-tight">Create your account</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Public browsing needs no account — register to save listings, searches and alerts.
      </p>

      <GoogleSignInGate enabled={googleEnabled} label="Sign up with Google" callbackUrl={googleContinueUrl("user")}>
        {/* method="post": a submit that slips past the hydration guard never puts fields in the URL */}
        <form method="post" onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="name">
              Full name <span className="text-destructive">*</span>
            </Label>
            <Input
              id="name"
              type="text"
              autoComplete="name"
              placeholder="e.g. Nurul Aisyah binti Ahmad"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={!!errors.name}
              className={cn(errors.name && "border-destructive focus-visible:ring-destructive")}
            />
            {errors.name && <p className="text-xs text-destructive">{errors.name}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="email">
              Email <span className="text-destructive">*</span>
            </Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={!!errors.email}
              className={cn(errors.email && "border-destructive focus-visible:ring-destructive")}
            />
            {errors.email && <p className="text-xs text-destructive">{errors.email}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="password">
              Password <span className="text-destructive">*</span>
            </Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Minimum 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={!!errors.password}
                className={cn("pr-10", errors.password && "border-destructive focus-visible:ring-destructive")}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.password && <p className="text-xs text-destructive">{errors.password}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="confirm">
              Confirm password <span className="text-destructive">*</span>
            </Label>
            <Input
              id="confirm"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              placeholder="Repeat your password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              aria-invalid={!!errors.confirm}
              className={cn(errors.confirm && "border-destructive focus-visible:ring-destructive")}
            />
            {errors.confirm && <p className="text-xs text-destructive">{errors.confirm}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="phone">
              Phone <span className="text-xs font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Input
              id="phone"
              type="tel"
              autoComplete="tel"
              placeholder="+60 12-345 6789"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>

          <div
            className="flex cursor-pointer items-start gap-2.5 rounded-md bg-muted/50 p-3 text-sm transition-colors hover:bg-muted"
            onClick={() => setNewsletter((v) => !v)}
            role="group"
          >
            <Checkbox
              checked={newsletter}
              aria-label="Subscribe to the PropertyZentra newsletter"
              className="mt-0.5 h-5 w-5"
            />
            <span className="text-muted-foreground">
              Email me the monthly PropertyZentra market digest — subsale price movements, rate updates and new area research. No spam, unsubscribe anytime.
            </span>
          </div>

          {errors.form && (
            <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2.5" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <p className="text-sm text-destructive">{errors.form}</p>
            </div>
          )}

          {/* Disabled until hydrated: an early click would otherwise do a native form submit. */}
          <Button type="submit" className="h-11 w-full" disabled={loading || !hydrated}>
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Creating account...
              </>
            ) : (
              <>
                {!hydrated && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Create account
              </>
            )}
          </Button>
        </form>
      </GoogleSignInGate>

      <p className="mt-5 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-foreground underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
