/**
 * [INPUT]: depends on the OwnerAnalyticsDashboard client island in ./_components
 * [OUTPUT]: exports the Owner Analytics admin page and its metadata
 * [POS]: server entry of the owner analytics screen; it renders one client island and holds no data logic
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Metadata } from "next";
import { OwnerAnalyticsDashboard } from "./_components/owner-analytics-dashboard";

export const metadata: Metadata = {
  title: "Owner Analytics",
  description: "Platform-wide counts for AI usage, accounts, listings, memory and the knowledge base.",
};

export default function AdminOwnerAnalyticsPage() {
  return <OwnerAnalyticsDashboard />;
}
