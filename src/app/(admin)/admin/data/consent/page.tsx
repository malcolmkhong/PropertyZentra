import type { Metadata } from "next";
import { AdminConsentManager } from "./_components/admin-consent-manager";

export const metadata: Metadata = {
  title: "Consent Audit",
  description: "Read-only AI consent state for PDPA governance.",
};

export default function AdminConsentPage() {
  return <AdminConsentManager />;
}
