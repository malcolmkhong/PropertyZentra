"use client";

import { useEffect, useState } from "react";
import { useSession } from "@/lib/auth/client/use-session";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { apiErrorMessage, apiJson } from "@/lib/core/api-client";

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
  const { refetch: refreshSession } = useSession();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await apiJson<Profile>("/api/account", { cache: "no-store" });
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

  const setField = <K extends keyof Profile>(key: K, value: Profile[K]) => {
    setProfile((current) => (current ? { ...current, [key]: value } : current));
    setFieldError(null);
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!profile) return;
    if (profile.name.trim().length < 2) {
      setFieldError("Name must be at least 2 characters.");
      return;
    }
    setSaving(true);
    setFieldError(null);
    try {
      await apiJson("/api/account", {
        method: "PATCH",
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
      }, "Could not save your profile.");
      toast.success("Profile updated", { description: "Your details and notification preferences have been saved." });
      // Refresh the session so the account sidebar reflects a new name immediately.
      void refreshSession();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Network error — please try again."));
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
        Keep your details current and choose which emails PropertyZentra sends you.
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
                onChange={(event) => setField("name", event.target.value)}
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
                onChange={(event) => setField("phone", event.target.value)}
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
                onChange={(event) => setField("agency", event.target.value)}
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
              onChange={(event) => setField("bio", event.target.value)}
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
                onCheckedChange={(checked) => setField("emailNotifications", checked)}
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
                onCheckedChange={(checked) => setField("priceAlertEmails", checked)}
                aria-label="Toggle price alert emails"
              />
            </div>
            <div className="flex items-center justify-between gap-4 rounded-md border p-3.5">
              <div>
                <p className="text-sm font-medium">Monthly market newsletter</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  The PropertyZentra digest — subsale price movements, rate updates and new area research.
                </p>
              </div>
              <Switch
                checked={profile.newsletter}
                onCheckedChange={(checked) => setField("newsletter", checked)}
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
            ] as const).map(([key, title, description]) => (
              <div key={key} className="flex items-center justify-between gap-4 rounded-md border p-3.5">
                <div>
                  <p className="text-sm font-medium">{title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
                </div>
                <Switch
                  checked={profile[key]}
                  onCheckedChange={(checked) => setField(key, checked)}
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
