/**
 * [INPUT]: depends on Prisma BlogPost, approval closure, notifications and public cache invalidation
 * [OUTPUT]: publishDueScheduledPosts scheduler helper
 * [POS]: scheduled blog publisher; invalidates the public content cache after publishing
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
/**
 * Blog publishing rules shared by the scheduler. A post with status SCHEDULED
 * goes live once its scheduledAt time has passed.
 */
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { closePendingApprovals } from "@/lib/approvals/approvals";
import { notifyAdmins } from "@/lib/notifications/notify";
import { invalidatePublicCache, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";

/** Publish every SCHEDULED post whose time has come. Returns the number published. */
export async function publishDueScheduledPosts(now = new Date()): Promise<number> {
  const due = await db.blogPost.findMany({
    where: { status: "SCHEDULED", scheduledAt: { lte: now } },
    select: { id: true, title: true, slug: true },
    take: 20,
  });
  let published = 0;
  for (const post of due) {
    // guarded update: skips a post that was edited or published by someone else meanwhile
    const { count } = await db.blogPost.updateMany({
      where: { id: post.id, status: "SCHEDULED" },
      data: { status: "PUBLISHED", publishedAt: now },
    });
    if (count === 0) continue;
    published++;
    await closePendingApprovals("BLOG", post.id, "APPROVED", "scheduler", "Published at its scheduled time");
    await auditLog({
      source: "scheduler",
      action: "blog_status",
      message: `Blog post "${post.title}" status: SCHEDULED -> PUBLISHED (scheduled time reached)`,
      meta: { id: post.id, by: "scheduler" },
    });
    await notifyAdmins(`Scheduled post published: ${post.title}`, "The post went live at its scheduled time.", `/blog/${post.slug}`);
  }
  if (published > 0) invalidatePublicCache(PUBLIC_CACHE_TAGS.content);
  return published;
}
