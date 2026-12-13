import { db } from "../src/lib/core/db";
import { CONSENT_POLICY_VERSION, CONSENT_TYPES } from "../src/features/consent";

/**
 * Backfill AI consent rows for accounts created before consent tracking.
 * Consent starts granted (opt-out) and the member can withdraw it any time.
 */
async function main() {
  const users = await db.user.findMany({ select: { id: true } });
  let created = 0;
  for (const user of users) {
    const existing = await db.aiDataConsent.findMany({ where: { userId: user.id }, select: { consentType: true } });
    const have = new Set(existing.map((row) => row.consentType));
    for (const consentType of CONSENT_TYPES) {
      if (have.has(consentType)) continue;
      await db.aiDataConsent.create({
        data: {
          userId: user.id,
          consentType,
          status: "ACTIVE",
          policyVersion: CONSENT_POLICY_VERSION,
          source: "backfill",
          grantedAt: new Date(),
        },
      });
      created += 1;
    }
  }
  console.log(`Consent rows created: ${created}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
