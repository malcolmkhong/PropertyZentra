-- Add LPEPH BIS verification fields to User.

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "licenseVerificationStatus" TEXT NOT NULL DEFAULT 'UNVERIFIED',
  ADD COLUMN IF NOT EXISTS "licenseVerificationCategory" TEXT,
  ADD COLUMN IF NOT EXISTS "licenseVerifiedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "licenseVerificationExpiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "licenseVerifiedName" TEXT,
  ADD COLUMN IF NOT EXISTS "licenseVerifiedFirm" TEXT,
  ADD COLUMN IF NOT EXISTS "licenseVerifiedFirmNo" TEXT,
  ADD COLUMN IF NOT EXISTS "licenseVerifiedPhotoUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "licenseVerificationReason" TEXT;
