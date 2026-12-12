/**
 * View counters for listings and blog posts. Counts are for the admin and the
 * agent dashboards only — they are never shown on the public site.
 *
 * Raw UPDATEs on purpose: a Prisma update would also stamp updatedAt, so
 * every page view would make a record look "updated today".
 */
import { db } from "@/lib/core/db";

/** +1 view on a listing; never throws (analytics must not break a page). */
export async function recordPropertyView(propertyId: string): Promise<void> {
  try {
    await db.$executeRaw`UPDATE "Property" SET "viewCount" = "viewCount" + 1 WHERE "id" = ${propertyId}`;
  } catch {
    // ignore
  }
}

/** +1 view on a blog post; never throws. */
export async function recordBlogPostView(postId: string): Promise<void> {
  try {
    await db.$executeRaw`UPDATE "BlogPost" SET "views" = "views" + 1 WHERE "id" = ${postId}`;
  } catch {
    // ignore
  }
}
