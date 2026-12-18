import { db } from "@/lib/core/db";
import { parseList, PROPERTY_TYPE_LABELS } from "@/lib/core/format";

export type AgentSampleListing = {
  slug: string;
  title: string;
  price: number;
  listingType: string;
  image: string | null;
};

export type AgentProfile = {
  id: string;
  name: string;
  avatar: string | null;
  verifiedPhoto: string | null;
  bio: string | null;
  agency: string | null;
  license: string | null;
  verifiedAt: Date | null;
  memberSince: Date;
  verified: boolean;
  forSale: number;
  forRent: number;
  total: number;
  states: string[];
  specialties: string[];
  samples: AgentSampleListing[];
};

export type AgentDirectoryStats = {
  agents: number;
  activeListings: number;
  statesCovered: number;
  verifiedAgents: number;
};

/**
 * Loads every APPROVED agent and aggregates their ACTIVE listings into a
 * directory profile. No personal contact details (phone/email) are exposed —
 * contacting happens through the site's inquiry flow.
 */
export async function loadAgentDirectory(): Promise<{
  profiles: AgentProfile[];
  stats: AgentDirectoryStats;
  states: string[];
}> {
  const agents = await db.user.findMany({
    where: { role: "AGENT", agentStatus: "APPROVED", licenseVerificationStatus: "VERIFIED", licenseVerificationExpiresAt: { gt: new Date() } },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      avatar: true,
      licenseVerifiedPhotoUrl: true,
      bio: true,
      agency: true,
      license: true,
      licenseVerifiedFirm: true,
      licenseVerifiedAt: true,
      createdAt: true,
    },
  });

  const agentIds = agents.map((agent) => agent.id);

  const listings =
    agentIds.length > 0
      ? await db.property.findMany({
          where: { agentId: { in: agentIds }, status: "ACTIVE" },
          orderBy: { postedAt: "desc" },
          select: {
            agentId: true,
            listingType: true,
            propertyType: true,
            state: true,
            slug: true,
            title: true,
            price: true,
            images: true,
            area: { select: { state: true } },
          },
        })
      : [];

  const listingsByAgent = new Map<string, typeof listings>();
  for (const listing of listings) {
    if (!listing.agentId) continue;
    const agentListings = listingsByAgent.get(listing.agentId) ?? [];
    agentListings.push(listing);
    listingsByAgent.set(listing.agentId, agentListings);
  }

  const profiles: AgentProfile[] = agents.map((agent) => {
    const agentListings = listingsByAgent.get(agent.id) ?? [];
    const forSale = agentListings.filter((listing) => listing.listingType === "SALE").length;
    const forRent = agentListings.filter((listing) => listing.listingType === "RENT").length;

    const stateSet = new Set<string>();
    for (const listing of agentListings) {
      const state = listing.area?.state ?? listing.state;
      if (state) stateSet.add(state);
    }

    // top property types → specialisations
    const typeCounts = new Map<string, number>();
    for (const listing of agentListings) typeCounts.set(listing.propertyType, (typeCounts.get(listing.propertyType) ?? 0) + 1);
    const specialties = [...typeCounts.entries()]
      .sort((first, second) => second[1] - first[1])
      .slice(0, 3)
      .map(([propertyType]) => PROPERTY_TYPE_LABELS[propertyType] ?? propertyType);

    const samples: AgentSampleListing[] = agentListings.slice(0, 3).map((listing) => ({
      slug: listing.slug,
      title: listing.title,
      price: listing.price,
      listingType: listing.listingType,
      image: parseList<string>(listing.images)[0] ?? null,
    }));

    return {
      id: agent.id,
      name: agent.name,
      avatar: agent.avatar,
      verifiedPhoto: agent.licenseVerifiedPhotoUrl,
      bio: agent.bio,
      agency: agent.agency ?? agent.licenseVerifiedFirm,
      license: agent.license,
      verifiedAt: agent.licenseVerifiedAt,
      memberSince: agent.createdAt,
      verified: true,
      forSale,
      forRent,
      total: agentListings.length,
      states: [...stateSet].sort(),
      specialties: specialties.length > 0 ? specialties : ["General practice"],
      samples,
    };
  });

  const allStates = new Set<string>();
  for (const profile of profiles) for (const state of profile.states) allStates.add(state);

  const stats: AgentDirectoryStats = {
    agents: profiles.length,
    activeListings: listings.length,
    statesCovered: allStates.size,
    verifiedAgents: profiles.filter((profile) => profile.verified).length,
  };

  return { profiles, stats, states: [...allStates].sort() };
}

export type AgentQuery = {
  q: string;
  state: string;
  listingType: string;
  verified: string;
  sort: string;
};

/** In-memory filtering + sorting over the (small) agent directory. */
export function filterAgents(profiles: AgentProfile[], query: AgentQuery): AgentProfile[] {
  let matches = profiles;

  const searchText = query.q.trim().toLowerCase();
  if (searchText) {
    matches = matches.filter(
      (profile) =>
        profile.name.toLowerCase().includes(searchText) ||
        (profile.agency ?? "").toLowerCase().includes(searchText) ||
        (profile.license ?? "").toLowerCase().includes(searchText) ||
        (profile.bio ?? "").toLowerCase().includes(searchText)
    );
  }

  if (query.state) matches = matches.filter((profile) => profile.states.includes(query.state));

  if (query.listingType === "SALE") matches = matches.filter((profile) => profile.forSale > 0);
  if (query.listingType === "RENT") matches = matches.filter((profile) => profile.forRent > 0);

  if (query.verified === "1") matches = matches.filter((profile) => profile.verified);

  switch (query.sort) {
    case "listings":
      matches = [...matches].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
      break;
    case "newest":
      matches = [...matches].sort(
        (a, b) => new Date(b.memberSince).getTime() - new Date(a.memberSince).getTime()
      );
      break;
    default:
      matches = [...matches].sort((a, b) => a.name.localeCompare(b.name));
  }

  return matches;
}
