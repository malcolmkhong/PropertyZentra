import type { Metadata } from "next";
import { ModelCatalogueManager } from "./_components/model-catalogue-manager";

export const metadata: Metadata = {
  title: "AI Models",
  description: "Cloudflare AI Gateway model catalogue, pricing metadata, defaults and role assignments.",
};

export default function AdminModelsPage() {
  return <ModelCatalogueManager />;
}
