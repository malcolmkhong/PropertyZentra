import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BookOpen, Clock3 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/core/format";
import type { ArticleCardData } from "./article-card";

/**
 * Wide card for the latest published blog article.
 */
export function FeaturedArticleCard({ item }: { item: ArticleCardData }) {
  return (
    <Link
      href={`/blog/${item.slug}`}
      className="group grid overflow-hidden rounded-lg border bg-card shadow-sm transition-shadow hover:shadow-md md:grid-cols-2"
    >
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-muted md:aspect-auto md:min-h-[300px]">
        {item.cover ? (
          <Image
            src={item.cover}
            alt={item.title}
            fill
            priority
            sizes="(max-width: 768px) 100vw, 50vw"
            className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-muted">
            <BookOpen className="h-10 w-10 text-muted-foreground/40" />
          </div>
        )}
        <Badge className="absolute left-3 top-3 max-w-[85%] truncate border-transparent bg-charcoal text-white">
          {item.category}
        </Badge>
      </div>
      <div className="flex flex-col justify-center gap-3 p-5 sm:p-7">
        <Badge variant="outline" className="w-fit border-bronze-100 bg-bronze-50 text-bronze-dark">
          Latest article
        </Badge>
        <h2 className="font-serif text-xl font-semibold leading-snug tracking-tight text-foreground transition-colors group-hover:text-bronze-dark sm:text-2xl">
          {item.title}
        </h2>
        <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">{item.excerpt}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{item.author}</span>
          {item.publishedAt && (
            <>
              <span aria-hidden="true" className="text-border">|</span>
              <time dateTime={item.publishedAt.toISOString()}>{formatDate(item.publishedAt)}</time>
            </>
          )}
          <span aria-hidden="true" className="text-border">|</span>
          <span className="inline-flex items-center gap-1.5">
            <Clock3 className="h-3.5 w-3.5 text-bronze" />
            {item.readingMinutes ?? 3} min read
          </span>
        </div>
        <span className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-bronze-dark">
          Read article
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}
