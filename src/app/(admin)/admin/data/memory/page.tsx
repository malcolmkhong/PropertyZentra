import type { Metadata } from "next";
import { MemoryManager } from "./_components/memory-manager";

export const metadata: Metadata = {
  title: "Memory Governance",
  description: "Inspect, edit and delete scoped AI memory records with audited support reasons.",
};

export default function AdminMemoryPage() {
  return <MemoryManager />;
}
