import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BadgeCheck, Newspaper } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/core/format";
import { newsCategoryLabel } from "./category-chips";
import type { NewsCardData } from "./news-card";

/**
 * Large horizontal card for the latest published news brief.
 */
export function FeaturedNewsCard({ item }: { item: NewsCardData }) {
  return (
    <Link
      href={`/news/${item.slug}`}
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
            <Newspaper className="h-10 w-10 text-muted-foreground/40" />
          </div>
        )}
        <Badge className="absolute left-3 top-3 border-transparent bg-charcoal text-white">
          {newsCategoryLabel(item.category)}
        </Badge>
      </div>
      <div className="flex flex-col justify-center gap-3 p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="border-bronze-100 bg-bronze-50 text-bronze-dark">
            Latest briefing
          </Badge>
          {item.aiSummary && (
            <Badge variant="outline" className="border-bronze-100 bg-bronze-50 text-bronze-dark">
              AI summary
            </Badge>
          )}
        </div>
        <h2 className="font-serif text-xl font-semibold leading-snug tracking-tight text-foreground transition-colors group-hover:text-bronze-dark sm:text-2xl">
          {item.title}
        </h2>
        <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">{item.summary}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Newspaper className="h-3.5 w-3.5 text-bronze" />
            {item.publisher}
          </span>
          <span aria-hidden="true" className="text-border">|</span>
          <time dateTime={item.publishedAt.toISOString()}>{formatDate(item.publishedAt)}</time>
          {item.verifiedAt && (
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <BadgeCheck className="h-3.5 w-3.5" />
              Verified
            </span>
          )}
        </div>
        <span className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-bronze-dark">
          Read the brief
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}
