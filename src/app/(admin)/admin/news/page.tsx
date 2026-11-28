import type { Metadata } from "next";
import { db } from "@/lib/db";
import { NewsManager } from "./_components/news-manager";

export const metadata: Metadata = {
  title: "News",
  description: "Manage attributed news entries, AI summaries and publication states.",
};
export const dynamic = "force-dynamic";

export default async function AdminNewsPage() {
  const [articles, total] = await Promise.all([
    db.newsArticle.findMany({ orderBy: { publishedAt: "desc" }, take: 100 }),
    db.newsArticle.count(),
  ]);

  const items = articles.map((n) => ({
    id: n.id,
    slug: n.slug,
    title: n.title,
    summary: n.summary,
    content: n.content,
    publisher: n.publisher,
    sourceUrl: n.sourceUrl,
    cover: n.cover,
    category: n.category,
    aiSummary: n.aiSummary,
    relatedAreas: n.relatedAreas,
    relatedCategories: n.relatedCategories,
    status: n.status,
    publishedAt: n.publishedAt.toISOString(),
    verifiedAt: n.verifiedAt ? n.verifiedAt.toISOString() : null,
    createdAt: n.createdAt.toISOString(),
    updatedAt: n.updatedAt.toISOString(),
  }));

  return <NewsManager initialItems={items} initialTotal={total} />;
}
