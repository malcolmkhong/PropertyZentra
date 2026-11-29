"use client";

import { useState } from "react";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Loader2, ExternalLink, Building2 } from "lucide-react";

type ProfileValues = {
  name: string;
  email: string;
  phone: string;
  bio: string;
  agency: string;
  license: string;
  avatar: string;
};

export function AgentProfileForm({ profile, activeListings }: { profile: ProfileValues; activeListings: number }) {
  const router = useRouter();
  const [values, setValues] = useState(profile);
  const [saving, startTransition] = useTransition();

  const set = (key: keyof ProfileValues, value: string) => setValues((v) => ({ ...v, [key]: value }));

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await fetch("/api/agent/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error || "Could not save your profile.");
        return;
      }
      toast.success("Profile saved");
      router.refresh();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <div className="rounded-lg border bg-card p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-bronze-50 font-serif text-sm font-semibold text-bronze-dark">
              {values.name.charAt(0).toUpperCase()}
            </span>
            <div>
              <p className="text-sm font-medium">{values.name}</p>
              <p className="text-xs text-muted-foreground">{values.email}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-800">
              Approved agent
            </Badge>
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Building2 className="h-3.5 w-3.5" /> {activeListings} active
            </span>
          </div>
        </div>
        <a
          href="/agents"
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-bronze-dark hover:underline"
        >
          <ExternalLink className="h-3 w-3" /> View your public directory presence
        </a>
      </div>

      <div className="grid gap-4 rounded-lg border bg-card p-5 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="name">Display name *</Label>
          <Input id="name" required minLength={2} maxLength={80} value={values.name} onChange={(e) => set("name", e.target.value)} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="phone">Contact phone</Label>
          <Input id="phone" maxLength={40} value={values.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+6012-345 6789" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="agency">Agency / company</Label>
          <Input id="agency" maxLength={120} value={values.agency} onChange={(e) => set("agency", e.target.value)} placeholder="e.g. Hartanah Realty" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="license">REN/REA registration no.</Label>
          <Input id="license" maxLength={40} value={values.license} onChange={(e) => set("license", e.target.value)} placeholder="e.g. REN 12345" />
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor="bio">About you</Label>
          <Textarea
            id="bio"
            rows={5}
            maxLength={2000}
            value={values.bio}
            onChange={(e) => set("bio", e.target.value)}
            placeholder="Tell buyers and renters about your experience, coverage areas and specialities."
          />
        </div>
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={saving} className="bg-bronze text-white hover:bg-bronze-dark">
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save profile
        </Button>
      </div>
    </form>
  );
}
