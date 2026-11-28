import type { Metadata } from "next";
import { db } from "@/lib/db";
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

  const items = posts.map((p) => ({
    id: p.id,
    slug: p.slug,
    title: p.title,
    excerpt: p.excerpt,
    content: p.content,
    cover: p.cover,
    category: p.category,
    tags: p.tags,
    author: p.author,
    status: p.status,
    scheduledAt: p.scheduledAt ? p.scheduledAt.toISOString() : null,
    version: p.version,
    seoTitle: p.seoTitle,
    seoDescription: p.seoDescription,
    readingMinutes: p.readingMinutes,
    references: p.references,
    relatedAreas: p.relatedAreas,
    views: p.views,
    publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    versions: p.versions.map((v) => ({
      id: v.id,
      version: v.version,
      title: v.title,
      content: v.content,
      editedBy: v.editedBy,
      createdAt: v.createdAt.toISOString(),
    })),
  }));

  return <BlogManager initialItems={items} initialTotal={total} categories={categoryRows.map((c) => c.category)} />;
}
