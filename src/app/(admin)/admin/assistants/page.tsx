import type { Metadata } from "next";
import { AssistantsManager } from "./_components/assistants-manager";

export const metadata: Metadata = {
  title: "Assistants",
  description: "Configure the Console, Agent and PropertyZentra chat assistants: models, prices, tools and behaviour.",
};

export default function AdminAssistantsPage() {
  return <AssistantsManager />;
}
