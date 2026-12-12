import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { BlogManager } from "./_components/blog-manager";

export const metadata: Metadata = {
  title: "Blog",
  description: "Manage blog posts, editorial review states and publication scheduling.",
};
export const dynamic = "force-dynamic";

export default async function AdminBlogPage() {
  const [posts, categoryRows, total] = await Promise.all([
    db.blogPost.findMany({
      orderBy: { updatedAt: "desc" },
      take: 100,
      include: { versions: { orderBy: { version: "desc" } } },
    }),
    db.blogPost.findMany({ select: { category: true }, distinct: ["category"], orderBy: { category: "asc" } }),
    db.blogPost.count(),
  ]);

  const items = posts.map((post) => ({
    id: post.id,
    slug: post.slug,
    title: post.title,
    excerpt: post.excerpt,
    content: post.content,
    cover: post.cover,
    category: post.category,
    tags: post.tags,
    author: post.author,
    status: post.status,
    scheduledAt: post.scheduledAt ? post.scheduledAt.toISOString() : null,
    version: post.version,
    seoTitle: post.seoTitle,
    seoDescription: post.seoDescription,
    readingMinutes: post.readingMinutes,
    references: post.references,
    relatedAreas: post.relatedAreas,
    views: post.views,
    publishedAt: post.publishedAt ? post.publishedAt.toISOString() : null,
    createdAt: post.createdAt.toISOString(),
    updatedAt: post.updatedAt.toISOString(),
    versions: post.versions.map((version) => ({
      id: version.id,
      version: version.version,
      title: version.title,
      content: version.content,
      editedBy: version.editedBy,
      createdAt: version.createdAt.toISOString(),
    })),
  }));

  return <BlogManager initialItems={items} initialTotal={total} categories={categoryRows.map((row) => row.category)} />;
}
