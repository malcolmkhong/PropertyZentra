/**
 * [INPUT]: depends on the AccessAuditDashboard client island in ./_components
 * [OUTPUT]: exports the Access Audit admin page and its metadata
 * [POS]: server entry of /admin/data/access-audit; renders one client island and holds no data logic
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Metadata } from "next";
import { AccessAuditDashboard } from "./_components/access-audit-dashboard";

export const metadata: Metadata = {
  title: "Access Audit",
  description: "Admin audit trail for memory access, knowledge changes and system audit events.",
};

export default function AdminAccessAuditPage() {
  return <AccessAuditDashboard />;
}
