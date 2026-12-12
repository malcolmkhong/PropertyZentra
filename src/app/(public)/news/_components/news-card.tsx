import Image from "next/image";
import Link from "next/link";
import { BadgeCheck, Newspaper } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/core/format";
import { newsCategoryLabel } from "./category-chips";

export type NewsCardData = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  publisher: string;
  cover: string | null;
  category: string;
  aiSummary: boolean;
  publishedAt: Date;
  verifiedAt: Date | null;
};

export function NewsCard({ item }: { item: NewsCardData }) {
  return (
    <Link
      href={`/news/${item.slug}`}
      className="group flex flex-col overflow-hidden rounded-lg border bg-card shadow-sm transition-shadow hover:shadow-md"
    >
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-muted">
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
            <Newspaper className="h-8 w-8 text-muted-foreground/40" />
          </div>
        )}
        <Badge className="absolute left-3 top-3 border-transparent bg-charcoal text-white">
          {newsCategoryLabel(item.category)}
        </Badge>
      </div>
      <div className="flex flex-1 flex-col gap-2.5 p-4">
        <h3 className="font-serif text-base font-semibold leading-snug text-foreground transition-colors group-hover:text-bronze-dark sm:text-[17px]">
          {item.title}
        </h3>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Newspaper className="h-3.5 w-3.5 text-bronze" />
            <span className="max-w-[180px] truncate sm:max-w-none">{item.publisher}</span>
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
        {item.aiSummary && (
          <div>
            <Badge variant="outline" className="border-bronze-100 bg-bronze-50 text-bronze-dark">
              AI summary
            </Badge>
          </div>
        )}
        <p className="mt-auto line-clamp-2 text-sm leading-relaxed text-muted-foreground">{item.summary}</p>
      </div>
    </Link>
  );
}
