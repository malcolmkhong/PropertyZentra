"use client";

/**
 * A confirmation card's result line as people read it (readableResultText), with the same-site
 * paths the tool wrote turned into something to press: a file route of the site's API ("Admin-only
 * CSV download …: /api/admin/logs?format=csv&days=1") becomes a Download button, a page path a link
 * named after the page. Without `links` the path stays text (the post already shows a download block).
 */
import Link from "next/link";
import { ArrowUpRight, Download } from "lucide-react";
import { readableResultText } from "@/lib/core/format";
import { pageLabelFor } from "@/lib/ai/page-links";
import { useDock } from "./dock-context";

/** A same-site path in free text ("/api/admin/logs?…", "/property/x"): starts after a space, "(" or ":" and never at "//". */
const SITE_PATH = /(?<=^|[\s(:])(\/(?!\/)[A-Za-z0-9][^\s"'<>]*)/;
/** Sentence punctuation right after a path is not part of it. */
const TRAILING = /[.,;:)\]]+$/;

type Piece = { kind: "text"; text: string } | { kind: "path"; path: string };

/** The text cut at its same-site paths (trailing punctuation goes back to the text). */
export function resultPieces(text: string): Piece[] {
  const pieces: Piece[] = [];
  text.split(SITE_PATH).forEach((part, index) => {
    if (index % 2 === 0) {
      if (part) pieces.push({ kind: "text", text: part });
      return;
    }
    const tail = TRAILING.exec(part)?.[0] ?? "";
    pieces.push({ kind: "path", path: part.slice(0, part.length - tail.length) });
    if (tail) pieces.push({ kind: "text", text: tail });
  });
  return pieces;
}

/** Brackets left empty once an id was dropped from them: "started in the background (run )". */
const EMPTY_BRACKETS = /\s*\(\s*(?:run|id|ref|request)?\s*\)/gi;

/** readableResultText without brackets an id left empty. */
/** Alert conditions written as codes before an amount ("Mont Kiara BELOW RM 900,000" → "below RM 900,000"). */
const CONDITION_CODES = /\b(?:BELOW|ABOVE|Below|Above)(?= RM\b)/g;

export function readableResult(text: string): string {
  return readableResultText(text)
    .replace(EMPTY_BRACKETS, "")
    .replace(CONDITION_CODES, (code) => code.toLowerCase())
    .replace(/\s+([,.:;])/g, "$1")
    .trim();
}

/** readableResult for a piece of a sentence: its outer spaces stay (they sit next to a link). */
function readablePiece(text: string): string {
  const lead = /^\s*/.exec(text)?.[0] ?? "";
  const trail = /\s*$/.exec(text)?.[0] ?? "";
  const body = readableResult(text);
  return body ? `${lead ? " " : ""}${body}${trail ? " " : ""}` : lead || trail ? " " : "";
}

const BUTTON = "mx-0.5 inline-flex h-6 items-center gap-1 rounded-md border bg-background px-2 align-middle text-[11px] font-medium text-bronze-dark no-underline transition-colors hover:border-bronze hover:bg-bronze-50 max-sm:h-11 max-sm:px-3";

function PathLink({ path }: { path: string }) {
  const { t } = useDock();
  if (path.startsWith("/api/")) {
    const format = new URLSearchParams(path.split("?")[1] ?? "").get("format");
    return (
      <a href={path} download className={BUTTON}>
        <Download className="size-3" aria-hidden />
        {format ? `${t.downloadFile} ${format.toUpperCase()}` : t.downloadFile}
      </a>
    );
  }
  return (
    <Link href={path} className={BUTTON}>
      <ArrowUpRight className="size-3" aria-hidden />
      {t.openLink}: {pageLabelFor(path) ?? path}
    </Link>
  );
}

export function ResultText({ text, links = true }: { text: string; links?: boolean }) {
  if (!links) return <>{readableResult(text)}</>;
  return (
    <>
      {resultPieces(text).map((piece, index) =>
        piece.kind === "text" ? <span key={index}>{readablePiece(piece.text)}</span> : <PathLink key={index} path={piece.path} />,
      )}
    </>
  );
}
