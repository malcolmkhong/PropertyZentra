import type { Metadata } from "next";
import { KnowledgeManager } from "./_components/knowledge-manager";

export const metadata: Metadata = {
  title: "Knowledge Base",
  description: "Import and publish approved role-isolated AI guidance.",
};

export default function AdminKnowledgePage() {
  return <KnowledgeManager />;
}
