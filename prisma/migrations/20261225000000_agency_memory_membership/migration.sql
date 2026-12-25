-- R8: authoritative agency membership and audited agency memory sharing.
-- Existing free-text User.agency values seed membership once; sharing stays off until an admin enables it.
CREATE TABLE "Agency" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "memorySharingEnabled" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "Agency_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AgencyMembership" (
  "id" TEXT NOT NULL,
  "agencyId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'MEMBER',
  "canShareMemory" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "AgencyMembership_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AgencyMemoryAudit" (
  "id" TEXT NOT NULL,
  "agencyId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "namespace" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "memoryId" TEXT,
  "reason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AgencyMemoryAudit_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Agency_name_key" ON "Agency"("name");
CREATE UNIQUE INDEX "AgencyMembership_userId_key" ON "AgencyMembership"("userId");
CREATE INDEX "AgencyMembership_agencyId_idx" ON "AgencyMembership"("agencyId");
CREATE INDEX "AgencyMemoryAudit_agencyId_createdAt_idx" ON "AgencyMemoryAudit"("agencyId", "createdAt");
CREATE INDEX "AgencyMemoryAudit_userId_createdAt_idx" ON "AgencyMemoryAudit"("userId", "createdAt");

ALTER TABLE "AgencyMembership"
  ADD CONSTRAINT "AgencyMembership_agencyId_fkey"
  FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AgencyMembership"
  ADD CONSTRAINT "AgencyMembership_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AgencyMemoryAudit"
  ADD CONSTRAINT "AgencyMemoryAudit_agencyId_fkey"
  FOREIGN KEY ("agencyId") REFERENCES "Agency"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "Agency" ("id", "name", "memorySharingEnabled", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, names."name", false, NOW(), NOW()
FROM (
  SELECT DISTINCT btrim("agency") AS "name"
  FROM "User"
  WHERE "role" = 'AGENT' AND "agency" IS NOT NULL AND btrim("agency") <> ''
) AS names
ON CONFLICT ("name") DO NOTHING;

INSERT INTO "AgencyMembership" ("id", "agencyId", "userId", "role", "canShareMemory", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, a."id", u."id", 'MEMBER', false, NOW(), NOW()
FROM "User" AS u
JOIN "Agency" AS a ON a."name" = btrim(u."agency")
WHERE u."role" = 'AGENT' AND u."agency" IS NOT NULL AND btrim(u."agency") <> ''
ON CONFLICT ("userId") DO NOTHING;
