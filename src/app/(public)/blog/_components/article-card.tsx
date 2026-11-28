import Image from "next/image";
import Link from "next/link";
import { BookOpen, Clock3, Eye } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";

export type ArticleCardData = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  cover: string | null;
  category: string;
  author: string;
  readingMinutes: number | null;
  views: number;
  publishedAt: Date | null;
};

export function ArticleCard({ item }: { item: ArticleCardData }) {
  return (
    <Link
      href={`/blog/${item.slug}`}
      className="group flex flex-col overflow-hidden rounded-lg border bg-card shadow-sm transition-shadow hover:shadow-md"
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted">
        {item.cover ? (
          <Image
            src={item.cover}
            alt={item.title}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-muted">
            <BookOpen className="h-8 w-8 text-muted-foreground/40" />
          </div>
        )}
        <Badge className="absolute left-3 top-3 max-w-[85%] truncate border-transparent bg-charcoal text-white">
          {item.category}
        </Badge>
      </div>
      <div className="flex flex-1 flex-col gap-2.5 p-4">
        <h3 className="font-serif text-base font-semibold leading-snug text-foreground transition-colors group-hover:text-bronze-dark sm:text-[17px]">
          {item.title}
        </h3>
        <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">{item.excerpt}</p>
        <div className="mt-auto space-y-2.5 pt-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{item.author}</span>
            {item.publishedAt && (
              <>
                <span aria-hidden="true" className="text-border">|</span>
                <time dateTime={item.publishedAt.toISOString()}>{formatDate(item.publishedAt)}</time>
              </>
            )}
          </div>
          <div className="flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Clock3 className="h-3.5 w-3.5 text-bronze" />
              {item.readingMinutes ?? Math.max(3, Math.round(item.excerpt.split(/\s+/).length / 200))} min read
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Eye className="h-3.5 w-3.5" />
              {item.views.toLocaleString("en-MY")} views
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
