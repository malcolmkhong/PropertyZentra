"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { toast } from "sonner";
import { AlertCircle, Check, Copy, Eye, EyeOff, Loader2, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

const DEMO_ACCOUNTS = [
  { role: "ADMIN", email: "admin@rumahiq.my", password: "Admin123!" },
  { role: "AGENT", email: "sarah.lim@rumahiq.my", password: "Agent123!" },
  { role: "USER", email: "user@rumahiq.my", password: "User123!" },
];

type Errors = { email?: string; password?: string; form?: string };

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl") || "";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const validate = (): boolean => {
    const next: Errors = {};
    if (!email.trim()) next.email = "Email is required.";
    if (!password) next.password = "Password is required.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    if (!validate()) return;
    setLoading(true);
    try {
      const result = await signIn("credentials", { redirect: false, email: email.trim(), password });
      if (result?.error) {
        const message = "Invalid email or password";
        setErrors({ form: message });
        toast.error(message);
        return;
      }
      // Read the fresh session to branch admins to the dashboard.
      let role = "USER";
      try {
        const res = await fetch("/api/auth/session", { cache: "no-store" });
        const session = await res.json();
        role = session?.user?.role || "USER";
      } catch {
        // Non-blocking: fall back to the account area.
      }
      toast.success("Signed in", { description: "Welcome back to RumahIQ." });
      const portalHome = role === "ADMIN" ? "/admin" : role === "AGENT" ? "/agent" : "/account";
      router.push(callbackUrl || portalHome);
      router.refresh();
    } catch {
      const message = "Something went wrong. Please try again.";
      setErrors({ form: message });
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const copyCredential = async (a: (typeof DEMO_ACCOUNTS)[number]) => {
    const text = `${a.email} / ${a.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(a.email);
      toast.success("Credentials copied", { description: text });
      setTimeout(() => setCopied((c) => (c === a.email ? null : c)), 1600);
    } catch {
      toast.error("Copy failed", { description: "Your browser blocked clipboard access. Fill the form by clicking the account row instead." });
    }
  };

  const fillCredential = (a: (typeof DEMO_ACCOUNTS)[number]) => {
    setEmail(a.email);
    setPassword(a.password);
    setErrors({});
  };

  return (
    <div className="rounded-lg border bg-card p-6 shadow-sm sm:p-8">
      <h1 className="font-serif text-2xl font-semibold tracking-tight">Welcome back</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        Sign in to manage your saved properties, searches and price alerts.
      </p>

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

      <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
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

        <Button type="submit" className="h-11 w-full" disabled={loading}>
          {loading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Signing in...
            </>
          ) : (
            "Sign in"
          )}
        </Button>
      </form>

      <p className="mt-5 text-center text-sm text-muted-foreground">
        New to RumahIQ?{" "}
        <Link href="/register" className="font-medium text-foreground underline-offset-4 hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}
