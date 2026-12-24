/**
 * [INPUT]: depends on Better Auth client, portal landing rules and the client analytics gateway
 * [OUTPUT]: exports LoginForm with email sign-in, portal switching and consent-gated sign-in event
 * [POS]: login page client island; resolves the account role and routes to the correct portal
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth/client";
import { toast } from "sonner";
import {
  AlertCircle,
  Building2,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
  User as UserIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import {
  LOGIN_METHODS,
  ROLE_LABEL,
  isLoginMethodKey,
  resolveLoginLanding,
  roleToLoginMethod,
  type LoginMethodKey,
  type Role,
} from "@/lib/auth/permissions";
import { useHydrated } from "@/hooks/use-hydrated";
import { cn } from "@/lib/core/utils";
import { captureClientEvent } from "@/lib/analytics/client";
import { DEMO_ACCOUNTS } from "@/lib/auth/demo-accounts";
import { GoogleSignInGate, googleContinueUrl } from "../../_components/google-sign-in";

type Errors = { email?: string; password?: string; form?: string };

const METHOD_ICONS = { user: UserIcon, agent: Building2, admin: ShieldCheck } as const;

const METHOD_SUBTITLE: Record<LoginMethodKey, string> = {
  user: "Sign in to manage your saved properties, searches and price alerts.",
  agent: "Sign in to manage your listings, enquiries, viewings and performance.",
  admin: "Sign in to the platform administration console.",
};

export function LoginForm({ googleEnabled }: { googleEnabled: boolean }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") || "";
  const portalParam = searchParams.get("portal");
  const initialPortal: LoginMethodKey = isLoginMethodKey(portalParam) ? portalParam : "user";

  const [portal, setPortal] = useState<LoginMethodKey>(initialPortal);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const method = LOGIN_METHODS.find((m) => m.key === portal) ?? LOGIN_METHODS[0];

  const validate = (): boolean => {
    const fieldErrors: Errors = {};
    if (!email.trim()) fieldErrors.email = "Email is required.";
    if (!password) fieldErrors.password = "Password is required.";
    setErrors(fieldErrors);
    return Object.keys(fieldErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    if (!validate()) return;
    setLoading(true);
    try {
      const result = await authClient.signIn.email({
        email: email.trim(),
        password,
      });
      if (result.error) {
        const error = result.error as { code?: string; message?: string };
        const message =
          error.code === "ACCOUNT_SUSPENDED"
            ? error.message || "This account has been suspended. Contact support if you think this is a mistake."
            : "Invalid email or password";
        setErrors({ form: message });
        toast.error(message);
        return;
      }

      // Read the fresh session to learn the account's actual role.
      let role: Role = "USER";
      try {
        const session = await authClient.getSession();
        const sessionUser = session.data?.user as { role?: string } | undefined;
        role = (sessionUser?.role || "USER") as Role;
      } catch {
        // Non-blocking: treat as a plain user account.
      }

      // Portal separation: the selected login method must admit this role.
      void captureClientEvent("user_signed_in", { method: "email", portal });
      const landing = resolveLoginLanding(portal, role, callbackUrl);
      if (landing.switched) {
        const expected = landing.method;
        toast.warning(`You used the ${method.label}, but this is a ${ROLE_LABEL[role]} account.`, {
          description: `Opened the ${ROLE_LABEL[role]} portal for you.`,
        });
        setPortal(expected);
        router.push(landing.href);
        router.refresh();
        return;
      }

      toast.success("Signed in", { description: `Welcome back to PropertyZentra — ${method.portal}.` });
      router.push(landing.href);
      router.refresh();
    } catch {
      const message = "Something went wrong. Please try again.";
      setErrors({ form: message });
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const copyCredential = async (account: (typeof DEMO_ACCOUNTS)[number]) => {
    const text = `${account.email} / ${account.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(account.email);
      toast.success("Credentials copied", { description: text });
      setTimeout(() => setCopied((c) => (c === account.email ? null : c)), 1600);
    } catch {
      toast.error("Copy failed", { description: "Your browser blocked clipboard access. Fill the form by clicking the account row instead." });
    }
  };

  const fillCredential = (account: (typeof DEMO_ACCOUNTS)[number]) => {
    setEmail(account.email);
    setPassword(account.password);
    setPortal(roleToLoginMethod(account.role as Role));
    setErrors({});
  };

  return (
    <div className="rounded-lg border bg-card p-6 shadow-sm sm:p-8">
      <h1 className="font-serif text-2xl font-semibold tracking-tight">Welcome back</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">{METHOD_SUBTITLE[portal]}</p>

      <GoogleSignInGate
        enabled={googleEnabled}
        label="Continue with Google"
        callbackUrl={googleContinueUrl(portal, callbackUrl)}
        error={searchParams.get("error")}
      >
        {DEMO_ACCOUNTS.length > 0 && (
          <div className="mt-5 rounded-lg border border-dashed bg-muted/60 p-3">
            <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              <KeyRound className="h-3.5 w-3.5" />
              Demo accounts
            </p>
            <ul className="mt-2 space-y-1">
              {DEMO_ACCOUNTS.map((a) => (
                <li
                  key={a.email}
                  className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 transition-colors hover:bg-background"
                >
                  <button
                    type="button"
                    onClick={() => fillCredential(a)}
                    className="min-w-0 flex-1 text-left text-xs text-muted-foreground"
                    title="Click to fill the form"
                  >
                    <span className="font-medium text-foreground">{a.email}</span>
                    <span className="mx-1.5 opacity-50">/</span>
                    <span>{a.password}</span>
                    <span className="ml-1.5 rounded bg-bronze-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-bronze-dark">
                      {a.role}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => copyCredential(a)}
                    aria-label={`Copy credentials for ${a.email}`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                  >
                    {copied === a.email ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* method="post": a submit that slips past the hydration guard never puts fields in the URL */}
        <form method="post" onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          {/* login method selector */}
          <div className="space-y-1.5">
            <Label htmlFor="login-method">Login method</Label>
            <Select value={portal} onValueChange={(v) => setPortal(v as LoginMethodKey)}>
              <SelectTrigger id="login-method" aria-label="Login method" className="h-auto min-h-11 w-full py-2">
                <span className="flex min-w-0 items-center gap-2.5 py-0.5 text-left">
                  {(() => {
                    const Icon = METHOD_ICONS[portal];
                    return <Icon className="h-4 w-4 shrink-0 text-bronze" aria-hidden="true" />;
                  })()}
                  <span className="min-w-0 leading-tight">
                    <span className="block text-sm font-medium">{method.label}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {method.portal} · {method.description}
                    </span>
                  </span>
                </span>
              </SelectTrigger>
              <SelectContent>
                {LOGIN_METHODS.map((method) => {
                  const Icon = METHOD_ICONS[method.key];
                  return (
                    <SelectItem key={method.key} value={method.key} textValue={method.label} className="py-2.5">
                      <span className="flex items-start gap-2.5">
                        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-bronze" aria-hidden="true" />
                        <span className="leading-tight">
                          <span className="block text-sm font-medium">{method.label}</span>
                          <span className="block text-[11px] text-muted-foreground">{method.description}</span>
                        </span>
                      </span>
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Pick the portal that matches your account. Each portal has its own dashboard and tools.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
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
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Password</Label>
              <span className="text-xs text-muted-foreground">Demo passwords are shown above</span>
            </div>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Your password"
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
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Signing in...
              </>
            ) : (
              <>
                {!hydrated && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {`Sign in to ${method.portal}`}
              </>
            )}
          </Button>
        </form>
      </GoogleSignInGate>

      <p className="mt-5 text-center text-sm text-muted-foreground">
        New to PropertyZentra?{" "}
        <Link href="/register" className="font-medium text-foreground underline-offset-4 hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}
