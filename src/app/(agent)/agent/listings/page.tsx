import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { getFreshUser } from "@/lib/auth/server/session";
import { ListingsManager } from "./_components/listings-manager";

export const metadata: Metadata = { title: "My Listings" };

export default async function AgentListingsPage() {
  const user = await getFreshUser();
  if (!user) return null;

  const listings = await db.property.findMany({
    where: { agentId: user.id },
    orderBy: { postedAt: "desc" },
    select: {
      id: true,
      slug: true,
      title: true,
      price: true,
      listingType: true,
      propertyType: true,
      status: true,
      verification: true,
      reviewNote: true,
      viewCount: true,
      postedAt: true,
      images: true,
      area: { select: { name: true } },
      _count: { select: { inquiries: true, appointments: true } },
    },
  });

  return <ListingsManager listings={listings} />;
}
