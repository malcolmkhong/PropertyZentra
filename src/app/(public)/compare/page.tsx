import type { Metadata } from "next";
import { CompareView } from "./_components/compare-view";

export const metadata: Metadata = {
  title: "Compare Properties | RumahIQ",
  description:
    "Compare up to three Malaysian subsale listings side by side — asking price, psf, built-up size, tenure, furnishing and estimated monthly repayments.",
  alternates: { canonical: "/compare" },
};

export default function ComparePage() {
  return <CompareView />;
}
