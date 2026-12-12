"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Building2, CheckCircle2, Clock3, XCircle, Loader2, ShieldCheck } from "lucide-react";
import { formatDate } from "@/lib/core/format";
import { apiErrorMessage, apiJson } from "@/lib/core/api-client";

type Values = { agency: string; license: string; phone: string; bio: string };

const STATUS_INFO: Record<string, { label: string; className: string; icon: typeof Clock3; hint: string }> = {
  PENDING: {
    label: "Under review",
    className: "border-bronze-light bg-bronze-100 text-bronze-dark",
    icon: Clock3,
    hint: "Our team is reviewing your application. You will be notified once a decision is made — usually within 1-2 business days.",
  },
  APPROVED: {
    label: "Approved",
    className: "border-emerald-200 bg-emerald-50 text-emerald-800",
    icon: CheckCircle2,
    hint: "Your agent account is active.",
  },
  REJECTED: {
    label: "Not approved",
    className: "border-destructive/40 bg-destructive/10 text-destructive",
    icon: XCircle,
    hint: "You can update your details and submit a new application below.",
  },
  SUSPENDED: {
    label: "Suspended",
    className: "border-destructive/40 bg-destructive/10 text-destructive",
    icon: XCircle,
    hint: "Your agent account has been suspended. Please contact support for assistance.",
  },
};

export function AgentApplicationCard({
  role,
  agentStatus,
  agentAppliedAt,
  agentReviewNote,
  defaults,
}: {
  role: string;
  agentStatus: string;
  agentAppliedAt: Date | string | null;
  agentReviewNote: string | null;
  defaults: Values;
}) {
  const router = useRouter();
  const [values, setValues] = useState<Values>(defaults);
  const [submitting, startTransition] = useTransition();

  const setField = (key: keyof Values, value: string) => setValues((current) => ({ ...current, [key]: value }));

  if (role === "AGENT" && agentStatus === "APPROVED") {
    return (
      <Alert className="border-emerald-200 bg-emerald-50">
        <CheckCircle2 className="h-4 w-4 text-emerald-700" />
        <AlertTitle className="text-emerald-800">You are an approved agent</AlertTitle>
        <AlertDescription className="text-emerald-800/80">
          <span className="mb-3 block">
            Your agent account is active — manage listings, enquiries and viewings from the Agent Hub.
          </span>
          <Button asChild className="bg-bronze text-white hover:bg-bronze-dark">
            <Link href="/agent">Open Agent Hub</Link>
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  const statusInfo = agentStatus !== "NONE" ? STATUS_INFO[agentStatus] : null;

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      try {
        await apiJson("/api/agent/apply", { method: "POST", body: JSON.stringify(values) }, "Could not submit your application.");
      } catch (error) {
        toast.error(apiErrorMessage(error, "Could not submit your application."));
        return;
      }
      toast.success("Application submitted", {
        description: "Our team will review your details and notify you.",
      });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-5">
      {/* what agents get */}
      {agentStatus === "NONE" && (
        <div className="rounded-lg border bg-card p-5">
          <h3 className="inline-flex items-center gap-2 font-serif text-base font-semibold">
            <Building2 className="h-4 w-4 text-bronze" /> What an agent account unlocks
          </h3>
          <ul className="mt-3 grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
            <li className="flex items-start gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-bronze" /> Publish listings after a quick verification</li>
            <li className="flex items-start gap-2"><Building2 className="mt-0.5 h-4 w-4 shrink-0 text-bronze" /> Appear in the public agents directory</li>
            <li className="flex items-start gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-bronze" /> Manage buyer enquiries with a lead pipeline</li>
            <li className="flex items-start gap-2"><Building2 className="mt-0.5 h-4 w-4 shrink-0 text-bronze" /> Confirm and track property viewings</li>
          </ul>
        </div>
      )}

      {/* status card */}
      {statusInfo && (
        <div className="rounded-lg border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant="outline" className={`text-[11px] ${statusInfo.className}`}>
              <statusInfo.icon className="mr-1 h-3 w-3" /> {statusInfo.label}
            </Badge>
            {agentAppliedAt && <span className="text-xs text-muted-foreground">Applied {formatDate(agentAppliedAt)}</span>}
          </div>
          <p className="mt-3 text-sm text-muted-foreground">{statusInfo.hint}</p>
          {agentStatus === "REJECTED" && agentReviewNote && (
            <p className="mt-2 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              Reviewer note: {agentReviewNote}
            </p>
          )}
          {agentStatus === "PENDING" && (
            <p className="mt-3 text-xs text-muted-foreground">
              You can keep browsing, saving and enquiring while your application is in review.
            </p>
          )}
        </div>
      )}

      {/* application form */}
      {agentStatus !== "PENDING" && agentStatus !== "SUSPENDED" && (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4 rounded-lg border bg-card p-5">
          <h3 className="font-serif text-base font-semibold">
            {agentStatus === "REJECTED" ? "Submit a new application" : "Agent application"}
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="agency">Agency / company name *</Label>
              <Input
                id="agency"
                required
                minLength={2}
                maxLength={120}
                value={values.agency}
                onChange={(event) => setField("agency", event.target.value)}
                placeholder="e.g. Hartanah Realty Sdn Bhd"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="license">REN / REA registration no. *</Label>
              <Input
                id="license"
                required
                minLength={3}
                maxLength={40}
                value={values.license}
                onChange={(event) => setField("license", event.target.value)}
                placeholder="e.g. REN 12345 / REA 1234"
              />
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="phone">Contact number *</Label>
              <Input
                id="phone"
                required
                minLength={6}
                maxLength={40}
                value={values.phone}
                onChange={(event) => setField("phone", event.target.value)}
                placeholder="+6012-345 6789"
              />
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor="bio">About your practice (optional)</Label>
              <Textarea
                id="bio"
                rows={4}
                maxLength={2000}
                value={values.bio}
                onChange={(event) => setField("bio", event.target.value)}
                placeholder="Your experience, coverage areas, specialities — shown on your public agent profile."
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            By applying you confirm your registration details are accurate. Listings you publish are reviewed by our team before going live.
          </p>
          <div className="flex justify-end">
            <Button type="submit" disabled={submitting} className="bg-bronze text-white hover:bg-bronze-dark">
              {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Submit application
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
