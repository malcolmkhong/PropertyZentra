import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { getFreshUser } from "@/lib/auth/server/session";
import { AgentProfileForm } from "./_components/profile-form";
import { AvailabilityForm } from "./_components/availability-form";

export const metadata: Metadata = { title: "Agent Profile" };

export default async function AgentProfilePage() {
  const user = await getFreshUser();
  if (!user) return null;

  const [profile, stats] = await Promise.all([
    db.user.findUnique({
      where: { id: user.id },
      select: {
        name: true, email: true, phone: true, bio: true, agency: true, license: true, avatar: true, agentStatus: true, createdAt: true,
        licenseVerificationStatus: true, licenseVerificationCategory: true, licenseVerifiedAt: true,
        licenseVerificationExpiresAt: true, licenseVerifiedName: true, licenseVerifiedFirm: true,
        licenseVerifiedFirmNo: true, licenseVerifiedPhotoUrl: true, licenseVerificationReason: true,
      },
    }),
    db.property.count({ where: { agentId: user.id, status: "ACTIVE" } }),
  ]);
  if (!profile) return null;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <div>
        <h2 className="font-serif text-xl font-semibold tracking-tight">Agent profile</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Your business information appears on the public agents directory and every listing you publish.
        </p>
      </div>
      <AgentProfileForm
        profile={{
          name: profile.name,
          email: profile.email,
          phone: profile.phone ?? "",
          bio: profile.bio ?? "",
          avatar: profile.avatar ?? "",
        }}
        verification={{
          status: profile.licenseVerificationStatus,
          category: profile.licenseVerificationCategory,
          registrationNumber: profile.license,
          verifiedName: profile.licenseVerifiedName,
          verifiedFirm: profile.licenseVerifiedFirm,
          verifiedFirmNo: profile.licenseVerifiedFirmNo,
          verifiedAt: profile.licenseVerifiedAt,
          expiresAt: profile.licenseVerificationExpiresAt,
          photoUrl: profile.licenseVerifiedPhotoUrl,
          reason: profile.licenseVerificationReason,
        }}
        activeListings={stats}
      />
      <AvailabilityForm />
    </div>
  );
}
