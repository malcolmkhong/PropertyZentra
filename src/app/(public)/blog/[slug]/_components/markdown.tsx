import type { Heading, Nodes, Root } from "mdast";
import { toString as plainText } from "mdast-util-to-string";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

/** One "## " section heading: its unique anchor id and its plain text (formatting removed). */
export type ArticleHeading = { id: string; text: string };

/** Slugify a heading string into an anchor id. */
function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Every depth-2 heading in document order (code blocks are separate nodes, so "## " inside them never counts). */
function sectionHeadings(tree: Nodes): Heading[] {
  if (tree.type === "heading") return tree.depth === 2 ? [tree] : [];
  return "children" in tree ? tree.children.flatMap(sectionHeadings) : [];
}

/**
 * Parse the markdown once (same parser + GFM as the article body) and give every "## " heading a
 * unique id: repeats get "-2", "-3", …; a heading with no usable characters gets "section-<n>".
 * The same list feeds the table of contents and ArticleMarkdown, so every link has a target.
 */
export function extractHeadings(content: string): ArticleHeading[] {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(content);
  const usedIds = new Set<string>();
  return sectionHeadings(tree).map((heading, index) => {
    const text = plainText(heading).trim();
    const baseId = slugifyHeading(text) || `section-${index + 1}`;
    let id = baseId;
    for (let duplicateSuffix = 2; usedIds.has(id); duplicateSuffix++) id = `${baseId}-${duplicateSuffix}`;
    usedIds.add(id);
    return { id, text };
  });
}

/** Remark step: the n-th "## " heading of the rendered tree gets headings[n].id. */
function remarkHeadingIds(headings: ArticleHeading[]) {
  return (tree: Root) => {
    sectionHeadings(tree).forEach((heading, index) => {
      const id = headings[index]?.id;
      if (id) heading.data = { ...heading.data, hProperties: { ...heading.data?.hProperties, id } };
    });
  };
}

/**
 * Server-rendered markdown body with manual prose styling.
 * h2 elements receive the ids from `headings` (extractHeadings) so the TOC can anchor-navigate.
 */
export function ArticleMarkdown({ content, headings }: { content: string; headings: ArticleHeading[] }) {
  return (
    <div className="space-y-4 text-sm leading-relaxed text-foreground/90 [&_a]:font-medium [&_a]:text-bronze-dark [&_a]:underline [&_a]:underline-offset-2 [&_blockquote]:border-l-2 [&_blockquote]:border-bronze [&_blockquote]:pl-4 [&_blockquote]:text-muted-foreground [&_em]:text-muted-foreground [&_h2]:scroll-mt-24 [&_h3]:scroll-mt-24 [&_hr]:my-8 [&_hr]:border-border [&_li]:mt-1.5 [&_ol]:list-decimal [&_ol]:pl-6 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:pl-6">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, [remarkHeadingIds, headings]]}
        components={{
          h2: ({ id, children }) => (
            <h2 id={id} className="pt-4 font-serif text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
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
