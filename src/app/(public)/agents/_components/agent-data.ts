import { db } from "@/lib/db";
import { parseList, PROPERTY_TYPE_LABELS } from "@/lib/format";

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
  bio: string | null;
  agency: string | null;
  license: string | null;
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
    where: { role: "AGENT", agentStatus: "APPROVED" },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      avatar: true,
      bio: true,
      agency: true,
      license: true,
      createdAt: true,
    },
  });

  const ids = agents.map((a) => a.id);

  const listings =
    ids.length > 0
      ? await db.property.findMany({
          where: { agentId: { in: ids }, status: "ACTIVE" },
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

  const byAgent = new Map<string, typeof listings>();
  for (const l of listings) {
    if (!l.agentId) continue;
    const arr = byAgent.get(l.agentId) ?? [];
    arr.push(l);
    byAgent.set(l.agentId, arr);
  }

  const profiles: AgentProfile[] = agents.map((a) => {
    const own = byAgent.get(a.id) ?? [];
    const forSale = own.filter((l) => l.listingType === "SALE").length;
    const forRent = own.filter((l) => l.listingType === "RENT").length;

    const stateSet = new Set<string>();
    for (const l of own) {
      const s = l.area?.state ?? l.state;
      if (s) stateSet.add(s);
    }

    // top property types → specialisations
    const typeCounts = new Map<string, number>();
    for (const l of own) typeCounts.set(l.propertyType, (typeCounts.get(l.propertyType) ?? 0) + 1);
    const specialties = [...typeCounts.entries()]
      .sort((x, y) => y[1] - x[1])
      .slice(0, 3)
      .map(([t]) => PROPERTY_TYPE_LABELS[t] ?? t);

    const samples: AgentSampleListing[] = own.slice(0, 3).map((l) => ({
      slug: l.slug,
      title: l.title,
      price: l.price,
      listingType: l.listingType,
      image: parseList<string>(l.images)[0] ?? null,
    }));

    return {
      id: a.id,
      name: a.name,
      avatar: a.avatar,
      bio: a.bio,
      agency: a.agency,
      license: a.license,
      memberSince: a.createdAt,
      verified: Boolean(a.license?.trim()),
      forSale,
      forRent,
      total: own.length,
      states: [...stateSet].sort(),
      specialties: specialties.length > 0 ? specialties : ["General practice"],
      samples,
    };
  });

  const allStates = new Set<string>();
  for (const p of profiles) for (const s of p.states) allStates.add(s);

  const stats: AgentDirectoryStats = {
    agents: profiles.length,
    activeListings: listings.length,
    statesCovered: allStates.size,
    verifiedAgents: profiles.filter((p) => p.verified).length,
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
  let out = profiles;

  const q = query.q.trim().toLowerCase();
  if (q) {
    out = out.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.agency ?? "").toLowerCase().includes(q) ||
        (p.license ?? "").toLowerCase().includes(q) ||
        (p.bio ?? "").toLowerCase().includes(q)
    );
  }

  if (query.state) out = out.filter((p) => p.states.includes(query.state));

  if (query.listingType === "SALE") out = out.filter((p) => p.forSale > 0);
  if (query.listingType === "RENT") out = out.filter((p) => p.forRent > 0);

  if (query.verified === "1") out = out.filter((p) => p.verified);

  switch (query.sort) {
    case "listings":
      out = [...out].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
      break;
    case "newest":
      out = [...out].sort(
        (a, b) => new Date(b.memberSince).getTime() - new Date(a.memberSince).getTime()
      );
      break;
    default:
      out = [...out].sort((a, b) => a.name.localeCompare(b.name));
  }

  return out;
}
