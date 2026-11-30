"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";

type Profile = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  bio: string | null;
  agency: string | null;
  emailNotifications: boolean;
  priceAlertEmails: boolean;
  newsletter: boolean;
  notifyEnquiry: boolean;
  notifyAppointment: boolean;
  notifyListing: boolean;
  notifyAccount: boolean;
};

const FIELD_LIMITS = { name: 80, phone: 20, bio: 600, agency: 80 };

export function ProfileForm() {
  const { update: updateSession } = useSession();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/account", { cache: "no-store" });
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (!cancelled) {
          setProfile({
            id: data.id,
            name: data.name ?? "",
            email: data.email ?? "",
            phone: data.phone ?? "",
            bio: data.bio ?? "",
            agency: data.agency ?? "",
            emailNotifications: !!data.emailNotifications,
            priceAlertEmails: !!data.priceAlertEmails,
            newsletter: !!data.newsletter,
            notifyEnquiry: data.notifyEnquiry !== false,
            notifyAppointment: data.notifyAppointment !== false,
            notifyListing: data.notifyListing !== false,
            notifyAccount: data.notifyAccount !== false,
          });
        }
      } catch {
        if (!cancelled) setLoadError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const set = <K extends keyof Profile>(key: K, value: Profile[K]) => {
    setProfile((p) => (p ? { ...p, [key]: value } : p));
    setFieldError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (profile.name.trim().length < 2) {
      setFieldError("Name must be at least 2 characters.");
      return;
    }
    setSaving(true);
    setFieldError(null);
    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: profile.name.trim(),
          phone: profile.phone?.trim() || "",
          bio: profile.bio?.trim() || "",
          agency: profile.agency?.trim() || "",
          emailNotifications: profile.emailNotifications,
          priceAlertEmails: profile.priceAlertEmails,
          newsletter: profile.newsletter,
          notifyEnquiry: profile.notifyEnquiry,
          notifyAppointment: profile.notifyAppointment,
          notifyListing: profile.notifyListing,
          notifyAccount: profile.notifyAccount,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error || "Could not save your profile.");
        return;
      }
      toast.success("Profile updated", { description: "Your details and notification preferences have been saved." });
      // Refresh the JWT session so the account sidebar reflects a new name immediately.
      updateSession({ name: profile.name.trim() });
    } catch {
      toast.error("Network error — please try again.");
    } finally {
      setSaving(false);
    }
  };

  if (loadError) {
    return (
      <section className="rounded-lg border bg-card p-6 shadow-sm" aria-label="Profile settings">
        <h2 className="font-serif text-xl font-semibold tracking-tight">Profile & notifications</h2>
        <p className="mt-2 text-sm text-muted-foreground">Could not load your profile. Refresh the page to try again.</p>
      </section>
    );
  }

  return (
    <section className="rounded-lg border bg-card p-4 shadow-sm sm:p-6" aria-label="Profile settings">
      <h2 className="font-serif text-xl font-semibold tracking-tight">Profile & notifications</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Keep your details current and choose which emails RumahIQ sends you.
      </p>

      {!profile ? (
        <div className="mt-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : (
        <form onSubmit={handleSave} className="mt-6 space-y-6" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="profile-name">
                Full name <span className="text-destructive">*</span>
              </Label>
              <Input
                id="profile-name"
                value={profile.name}
                maxLength={FIELD_LIMITS.name}
                onChange={(e) => set("name", e.target.value)}
                autoComplete="name"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="profile-phone">Phone</Label>
              <Input
                id="profile-phone"
                type="tel"
                placeholder="+60 12-345 6789"
                value={profile.phone ?? ""}
                maxLength={FIELD_LIMITS.phone}
                onChange={(e) => set("phone", e.target.value)}
                autoComplete="tel"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="profile-email">Email</Label>
              <Input id="profile-email" value={profile.email} disabled aria-describedby="profile-email-hint" />
              <p id="profile-email-hint" className="text-xs text-muted-foreground">
                Email changes require verification — contact support to update it.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="profile-agency">Agency</Label>
              <Input
                id="profile-agency"
                placeholder="e.g. IQ Realty Sdn Bhd"
                value={profile.agency ?? ""}
                maxLength={FIELD_LIMITS.agency}
                onChange={(e) => set("agency", e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="profile-bio">About you</Label>
            <Textarea
              id="profile-bio"
              rows={3}
              placeholder="A short introduction — what you are looking for, preferred areas, budget range..."
              value={profile.bio ?? ""}
              maxLength={FIELD_LIMITS.bio}
              onChange={(e) => set("bio", e.target.value)}
            />
            <p className="text-right text-xs text-muted-foreground">
              {(profile.bio ?? "").length}/{FIELD_LIMITS.bio}
            </p>
          </div>

          <Separator />

          <fieldset className="space-y-4">
            <legend className="text-sm font-medium">Email preferences</legend>
            <div className="flex items-center justify-between gap-4 rounded-md border p-3.5">
              <div>
                <p className="text-sm font-medium">Account notifications</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Receipts, saved-listing confirmations and account security notices.
                </p>
              </div>
              <Switch
                checked={profile.emailNotifications}
                onCheckedChange={(v) => set("emailNotifications", v)}
                aria-label="Toggle account notifications"
              />
            </div>
            <div className="flex items-center justify-between gap-4 rounded-md border p-3.5">
              <div>
                <p className="text-sm font-medium">Price alert emails</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Notifications when listings or areas cross your target prices.
                </p>
              </div>
              <Switch
                checked={profile.priceAlertEmails}
                onCheckedChange={(v) => set("priceAlertEmails", v)}
                aria-label="Toggle price alert emails"
              />
            </div>
            <div className="flex items-center justify-between gap-4 rounded-md border p-3.5">
              <div>
                <p className="text-sm font-medium">Monthly market newsletter</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  The RumahIQ digest — subsale price movements, rate updates and new area research.
                </p>
              </div>
              <Switch
                checked={profile.newsletter}
                onCheckedChange={(v) => set("newsletter", v)}
                aria-label="Toggle monthly newsletter"
              />
            </div>
          </fieldset>

          <Separator />

          <fieldset className="space-y-4">
            <legend className="text-sm font-medium">In-portal notifications</legend>
            <p className="-mt-2 text-xs text-muted-foreground">
              Choose which event categories appear in your bell menu. System notices are always delivered.
            </p>
            {([
              ["notifyEnquiry", "Enquiries & replies", "New enquiries on your listings and replies on threads you started."],
              ["notifyAppointment", "Viewing appointments", "Viewing requests, confirmations, declines and completions."],
              ["notifyListing", "Listing updates", "Moderation results, approval decisions and review notes on your listings."],
              ["notifyAccount", "Account & security", "Agent application results, suspension notices and account changes."],
            ] as const).map(([key, title, desc]) => (
              <div key={key} className="flex items-center justify-between gap-4 rounded-md border p-3.5">
                <div>
                  <p className="text-sm font-medium">{title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{desc}</p>
                </div>
                <Switch
                  checked={profile[key]}
                  onCheckedChange={(v) => set(key, v)}
                  aria-label={`Toggle ${title.toLowerCase()}`}
                />
              </div>
            ))}
          </fieldset>

          {fieldError && <p className="text-sm text-destructive">{fieldError}</p>}

          <div className="flex items-center justify-end">
            <Button type="submit" disabled={saving}>
              {saving ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving...
                </>
              ) : (
                <>
                  <Save className="mr-2 h-4 w-4" /> Save changes
                </>
              )}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
