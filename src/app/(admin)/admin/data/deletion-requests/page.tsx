import type { Metadata } from "next";
import { DeletionRequestsManager } from "./_components/deletion-requests-manager";

export const metadata: Metadata = {
  title: "Deletion Requests",
  description: "Reviewed PDPA deletion queue for member accounts.",
};

export default function AdminDeletionRequestsPage() {
  return <DeletionRequestsManager />;
}
