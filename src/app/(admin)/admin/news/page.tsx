import type { Metadata } from "next";
import { db } from "@/lib/core/db";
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

  const items = articles.map((article) => ({
    id: article.id,
    slug: article.slug,
    title: article.title,
    summary: article.summary,
    content: article.content,
    publisher: article.publisher,
    sourceUrl: article.sourceUrl,
    cover: article.cover,
    category: article.category,
    aiSummary: article.aiSummary,
    relatedAreas: article.relatedAreas,
    relatedCategories: article.relatedCategories,
    status: article.status,
    publishedAt: article.publishedAt.toISOString(),
    verifiedAt: article.verifiedAt ? article.verifiedAt.toISOString() : null,
    createdAt: article.createdAt.toISOString(),
    updatedAt: article.updatedAt.toISOString(),
  }));

  return <NewsManager initialItems={items} initialTotal={total} />;
}
