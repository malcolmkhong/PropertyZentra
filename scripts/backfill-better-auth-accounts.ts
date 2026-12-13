import bcrypt from "bcryptjs";
import { db } from "../src/lib/core/db";

/**
 * Backfill Better Auth credential accounts from legacy User.password rows.
 * Better Auth sign-in looks up Account(providerId="credential", accountId=user.id).
 * Safe to re-run: users with an existing credential account are skipped.
 */
async function main() {
  const users = await db.user.findMany({
    where: {
      password: { not: null },
    },
    select: { id: true, password: true },
  });

  let created = 0;
  for (const user of users) {
    const password = user.password?.trim();
    if (!password) continue;
    const hasCredential = await db.account.findFirst({
      where: { userId: user.id, providerId: "credential" },
      select: { id: true },
    });
    if (hasCredential) continue;
    const hash = password.startsWith("$2") ? password : bcrypt.hashSync(password, 10);
    await db.account.create({
      data: {
        userId: user.id,
        accountId: user.id,
        providerId: "credential",
        password: hash,
      },
    });
    created += 1;
  }

  console.log(`Better Auth credential accounts backfilled: ${created}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
