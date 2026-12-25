import type { Metadata } from "next";
import { SummaryManager } from "./_components/summary-manager";

export const metadata: Metadata = {
  title: "Chat Summaries",
  description: "Inspect rolling chat summaries with a recorded support reason and audit trail.",
};

export default function AdminSummariesPage() {
  return <SummaryManager />;
}
