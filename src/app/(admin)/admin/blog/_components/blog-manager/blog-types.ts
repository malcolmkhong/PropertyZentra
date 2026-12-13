/** Admin blog manager: shared types, status lists, empty form and small pure helpers. */
import { parseList } from "@/lib/core/format";

export type VersionRow = {
  id: string;
  version: number;
  title: string;
  content: string;
  editedBy: string | null;
  createdAt: string;
};

export type BlogPostRow = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  cover: string | null;
  category: string;
  tags: string | null;
  author: string;
  status: string;
  scheduledAt: string | null;
  version: number;
  seoTitle: string | null;
  seoDescription: string | null;
  readingMinutes: number | null;
  references: string | null;
  relatedAreas: string | null;
  views: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  versions: VersionRow[];
};

export const STATUSES = ["DRAFT", "IN_REVIEW", "APPROVED", "SCHEDULED", "PUBLISHED", "ARCHIVED"];
export const PAGE_SIZE = 20;

export const STATUS_BADGE: Record<string, string> = {
  DRAFT: "border-transparent bg-muted text-muted-foreground",
  IN_REVIEW: "border-bronze-100 bg-bronze-50 text-bronze-dark",
  APPROVED: "",
  PUBLISHED: "border-transparent bg-emerald-700 text-white",
  SCHEDULED: "border-transparent bg-charcoal text-white",
  ARCHIVED: "border-transparent bg-muted text-muted-foreground",
};

/** Malaysia's fixed UTC offset (no daylight saving); schedule times are entered in Malaysia time whatever the browser's zone. */
const MALAYSIA_OFFSET = "+08:00";
const MALAYSIA_OFFSET_MS = 8 * 60 * 60 * 1000;

/** Instant → `<input type="datetime-local">` value in Malaysia time ("2026-12-10T15:00"); "" when empty or invalid. */
export function toMalaysiaInput(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() + MALAYSIA_OFFSET_MS).toISOString().slice(0, 16);
}

/** `datetime-local` value read as Malaysia time → ISO instant (the inverse of toMalaysiaInput); null when empty or invalid. */
export function malaysiaInputToIso(local: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(local)) return null;
  const date = new Date(`${local}${MALAYSIA_OFFSET}`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function wordsOf(content: string): number {
  return content.trim().split(/\s+/).filter(Boolean).length;
}

function referencesToText(json: string | null): string {
  const rows = parseList<{ label: string; url: string }>(json);
  return rows.map((reference) => `${reference.label} | ${reference.url}`).join("\n");
}


export type FormState = {
  title: string; slug: string; category: string; excerpt: string; content: string;
  cover: string; tags: string; author: string; status: string; scheduledAt: string;
  seoTitle: string; seoDescription: string; references: string; relatedAreas: string;
};

/** Typed single-field setter for the blog post form. */
export type SetBlogField = <K extends keyof FormState>(key: K, value: FormState[K]) => void;

export const EMPTY_FORM: FormState = {
  title: "", slug: "", category: "", excerpt: "", content: "", cover: "", tags: "",
  author: "PropertyZentra Editorial", status: "DRAFT", scheduledAt: "", seoTitle: "", seoDescription: "",
  references: "", relatedAreas: "",
};

export function formFromRow(row: BlogPostRow): FormState {
  return {
    title: row.title, slug: row.slug, category: row.category, excerpt: row.excerpt,
    content: row.content, cover: row.cover ?? "", tags: parseList<string>(row.tags).join(", "),
    author: row.author, status: row.status, scheduledAt: toMalaysiaInput(row.scheduledAt),
    seoTitle: row.seoTitle ?? "", seoDescription: row.seoDescription ?? "",
    references: referencesToText(row.references), relatedAreas: parseList<string>(row.relatedAreas).join(", "),
  };
}
