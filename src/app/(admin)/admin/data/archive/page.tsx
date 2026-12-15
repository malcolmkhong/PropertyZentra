/**
 * [INPUT]: depends on the ArchiveManager client island in ./_components
 * [OUTPUT]: exports the Chat Archives admin page and metadata
 * [POS]: server entry of /admin/data/archive; renders one client island and holds no data logic
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Metadata } from "next";
import { ArchiveManager } from "./_components/archive-manager";

export const metadata: Metadata = {
  title: "Chat Archives",
  description: "Inspect encrypted R2 chat archives and restore after checksum verification.",
};

export default function AdminArchivePage() {
  return <ArchiveManager />;
}
