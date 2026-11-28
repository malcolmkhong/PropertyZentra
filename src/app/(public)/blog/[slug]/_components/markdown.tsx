import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** Slugify a heading string so TOC anchors match rendered heading ids. */
export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Extract "## " level headings from markdown for the table of contents. */
export function extractHeadings(content: string): { id: string; text: string }[] {
  const headings: { id: string; text: string }[] = [];
  const seen = new Set<string>();
  for (const line of content.split("\n")) {
    if (line.startsWith("## ")) {
      const text = line.slice(3).trim();
      let id = slugifyHeading(text);
      if (!id) continue;
      let n = 2;
      while (seen.has(id)) id = `${slugifyHeading(text)}-${n++}`;
      seen.add(id);
      headings.push({ id, text });
    }
  }
  return headings;
}

function headingText(children: React.ReactNode): string {
  return String(children ?? "");
}

/**
 * Server-rendered markdown body with manual prose styling.
 * h2 elements receive ids matching extractHeadings() so the TOC can anchor-navigate.
 */
export function ArticleMarkdown({ content }: { content: string }) {
  return (
    <div className="space-y-4 text-sm leading-relaxed text-foreground/90 [&_a]:font-medium [&_a]:text-bronze-dark [&_a]:underline [&_a]:underline-offset-2 [&_blockquote]:border-l-2 [&_blockquote]:border-bronze [&_blockquote]:pl-4 [&_blockquote]:text-muted-foreground [&_em]:text-muted-foreground [&_h2]:scroll-mt-24 [&_h3]:scroll-mt-24 [&_hr]:my-8 [&_hr]:border-border [&_li]:mt-1.5 [&_ol]:list-decimal [&_ol]:pl-6 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-6">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h2: ({ children }) => (
            <h2 id={slugifyHeading(headingText(children))} className="pt-4 font-serif text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="pt-2 font-serif text-lg font-semibold tracking-tight text-foreground">
              {children}
            </h3>
          ),
          p: ({ children }) => <p className="leading-7">{children}</p>,
          table: ({ children }) => (
            <div className="overflow-x-auto rounded-lg border [&_table]:w-full [&_th]:bg-muted [&_th]:px-3 [&_th]:py-2 [&_td]:px-3 [&_td]:py-2 [&_td]:border-t text-sm">
              <table>{children}</table>
            </div>
          ),
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {children}
            </a>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
