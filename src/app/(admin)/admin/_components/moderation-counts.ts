/** Moderation queue sizes shared by the admin layout (sidebar badges) and the dashboard KPI cards. */
import { cache } from "react";
import { db } from "@/lib/core/db";

/** Listings, agent applications, enquiries and AI approvals waiting for an admin; cached per request. */
export const getModerationCounts = cache(async () => {
  const [pendingListings, pendingAgents, newEnquiries, pendingApprovals] = await Promise.all([
    db.property.count({ where: { status: { in: ["PENDING", "REJECTED"] } } }),
    db.user.count({ where: { agentStatus: "PENDING" } }),
    db.inquiry.count({ where: { status: "NEW" } }),
    db.approval.count({ where: { status: "PENDING" } }),
  ]);
  return { pendingListings, pendingAgents, newEnquiries, pendingApprovals };
});
