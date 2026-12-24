import type { Metadata } from "next";
import { CustomProvidersManager } from "./_components/custom-providers-manager";
import { GatewayRoutesManager } from "./_components/gateway-routes-manager";

export const metadata: Metadata = {
  title: "AI Providers",
  description: "Manage dynamic OpenAI- and Anthropic-compatible AI providers, credentials, model discovery and connection tests.",
};

export default function AdminAiProvidersPage() {
  return (
    <div className="grid gap-6">
      <CustomProvidersManager />
      <GatewayRoutesManager />
    </div>
  );
}
