/**
 * [INPUT]: depends on the DatasetGovernanceDashboard client island in ./_components
 * [OUTPUT]: exports the Dataset Governance admin page and metadata
 * [POS]: server entry of /admin/data/datasets; renders one client island and holds no data logic
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Metadata } from "next";
import { DatasetGovernanceDashboard } from "./_components/dataset-governance-dashboard";

export const metadata: Metadata = {
  title: "Dataset Governance",
  description: "Create, approve, export and expire evaluation dataset snapshots.",
};

export default function AdminDatasetsPage() {
  return <DatasetGovernanceDashboard />;
}
