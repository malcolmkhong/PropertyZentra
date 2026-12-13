/**
 * [INPUT]: depends on the CostDashboard client island in ./_components
 * [OUTPUT]: exports the AI Cost admin page and its metadata
 * [POS]: server entry of /admin/data/cost; renders one client island and holds no data logic
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Metadata } from "next";
import { CostDashboard } from "./_components/cost-dashboard";

export const metadata: Metadata = {
  title: "AI Cost",
  description: "Provider-priced AI usage, tokens and recent ledger entries.",
};

export default function AdminCostPage() {
  return <CostDashboard />;
}
