import type { Metadata } from "next";
import { ConsentManager } from "./_components/consent-manager";

export const metadata: Metadata = {
  title: "AI Consent",
  description: "Control AI memory, analytics and cross-border processing consent.",
};

export default function AccountConsentPage() {
  return <ConsentManager />;
}
