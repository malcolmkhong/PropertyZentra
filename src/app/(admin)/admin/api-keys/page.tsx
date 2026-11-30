import type { Metadata } from "next";
import { ApiKeysManager } from "./_components/api-keys-manager";

export const metadata: Metadata = { title: "API Keys" };

export default function AdminApiKeysPage() {
  return <ApiKeysManager />;
}
