/**
 * Listing reads — search, details / comparison, an agent's own listings and saved listings.
 * Every row the model receives carries the listing id, slug and page link so follow-up
 * questions ("compare the first two", "change its price") never have to guess a slug.
 * Scoping follows the screens: the public sees ACTIVE listings; an agent also sees their
 * own listings in any status; admins see every status.
 */
import { db } from "@/lib/core/db";
import type { Prisma } from "@prisma/client";
import { ALLOWED_STATUS, choiceKey, listingChoice, type ListingChoiceField } from "@/lib/property/server/listing-fields";
import { PROPERTY_TYPE_LABELS, TENURE_LABELS, formatPsf, formatRM, formatSqft, labelize, parseList } from "@/lib/core/format";
import { parseChoice } from "@/lib/services/service-utils";
import { argText, argNumber, codeLabel, countText, limitArg, rejectUnknownArgs, whenText } from "./shared";
import type { ExecutorMap, ToolArgs, ToolContext } from "./types";

const SORTS: Record<string, { label: string; orderBy: Prisma.PropertyOrderByWithRelationInput[] }> = {
  NEWEST: { label: "newest first", orderBy: [{ postedAt: "desc" }] },
  OLDEST: { label: "oldest first", orderBy: [{ postedAt: "asc" }] },
  PRICE_ASC: { label: "price, lowest first", orderBy: [{ price: "asc" }, { postedAt: "desc" }] },
  PRICE_DESC: { label: "price, highest first", orderBy: [{ price: "desc" }, { postedAt: "desc" }] },
  SIZE_DESC: { label: "built-up size, largest first", orderBy: [{ builtUp: "desc" }, { postedAt: "desc" }] },
  SIZE_ASC: { label: "built-up size, smallest first", orderBy: [{ builtUp: "asc" }, { postedAt: "desc" }] },
  VIEWS: { label: "most viewed first", orderBy: [{ viewCount: "desc" }, { postedAt: "desc" }] },
};
const SORT_WORDS: Record<string, string> = {
  CHEAPEST: "PRICE_ASC", LOWEST_PRICE: "PRICE_ASC", PRICE: "PRICE_ASC", PRICE_LOW_TO_HIGH: "PRICE_ASC",
  MOST_EXPENSIVE: "PRICE_DESC", EXPENSIVE: "PRICE_DESC", HIGHEST_PRICE: "PRICE_DESC", PRICE_HIGH_TO_LOW: "PRICE_DESC",
  LATEST: "NEWEST", RECENT: "NEWEST", NEW: "NEWEST", LARGEST: "SIZE_DESC", BIGGEST: "SIZE_DESC", SMALLEST: "SIZE_ASC",
  MOST_VIEWED: "VIEWS", POPULAR: "VIEWS",
};

const SEARCH_ARGS = ["query", "area", "city", "state", "propertyType", "listingType", "tenure", "minPrice", "maxPrice", "bedrooms", "minBedrooms", "maxBedrooms", "status", "sort", "limit", "offset"];

const LISTING_SELECT = {
  id: true, slug: true, title: true, price: true, city: true, state: true, bedrooms: true, bathrooms: true, carParks: true,
  propertyType: true, listingType: true, images: true, builtUp: true, tenure: true, status: true, agentId: true, viewCount: true,
  address: true, verification: true, latitude: true, longitude: true, originalPrice: true, featured: true,
  area: { select: { name: true } }, project: { select: { name: true } },
} satisfies Prisma.PropertySelect;
type ListingRow = Prisma.PropertyGetPayload<{ select: typeof LISTING_SELECT }>;

/** Listing choice argument: stored code or everyday word; refused with the valid list otherwise. */
function choiceArg(args: ToolArgs, field: ListingChoiceField): string | undefined {
  const parsed = listingChoice(field, args[field]);
  if ("error" in parsed) throw new Error(parsed.error);
  return parsed.value ?? undefined;
}

const typeLabel = (code: string) => PROPERTY_TYPE_LABELS[code] ?? labelize(code);

/** Price per sqft of a listing for sale (null for rentals and without a built-up size) — written by the tool, never left to the model (N11). */
const salePsf = (p: { listingType: string; price: number; builtUp: number | null }) => (p.listingType === "SALE" && p.builtUp ? p.price / p.builtUp : null);

/** "Apartment" / 公寓 / pangsapuri in everyday speech means any high-rise unit (N11): these types together. */
const HIGH_RISE_TYPES = ["CONDOMINIUM", "SERVICED_RESIDENCE", "APARTMENT"];
const HIGH_RISE_WORDS = ["HIGH_RISE", "HIGHRISE", "STRATA", "PANGSAPURI", "KONDOMINIUM", "公寓", "高楼", "高楼公寓"];

/** propertyType argument: one type, a list (array or "CONDOMINIUM, SERVICED_RESIDENCE") or a high-rise word (all high-rise types). */
function propertyTypesArg(raw: unknown): string[] {
  const parts = (Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[,|/]|\s+or\s+/i) : raw == null ? [] : [raw])
    .map((part) => String(part).trim()).filter(Boolean);
  const codes = parts.flatMap((part) => {
    if (HIGH_RISE_WORDS.includes(choiceKey(part) || part)) return HIGH_RISE_TYPES;
    const parsed = listingChoice("propertyType", part);
    if ("error" in parsed) throw new Error(`${parsed.error} For several types pass a list; "high-rise" means ${HIGH_RISE_TYPES.join(", ")}.`);
    return parsed.value ? [parsed.value] : [];
  });
  return [...new Set(codes)];
}
const place = (p: { area?: { name: string } | null; city: string | null; state: string | null }) => [p.area?.name, p.city ?? p.state].filter(Boolean).join(", ") || "—";

/** One result line the model can act on: facts + id, slug and page link. */
function listingLine(p: ListingRow, index: number, showStatus: boolean): string {
  const facts = [
    formatRM(p.price), p.listingType === "RENT" ? "for rent" : "for sale", typeLabel(p.propertyType), `${p.bedrooms} bd / ${p.bathrooms} ba`,
    formatSqft(p.builtUp), ...(salePsf(p) ? [formatPsf(salePsf(p))] : []), TENURE_LABELS[p.tenure] ?? labelize(p.tenure), place(p), ...(showStatus ? [`status ${codeLabel(p.status)}`] : []),
  ];
  return `${index + 1}. "${p.title}" — ${facts.join(" · ")} · id ${p.id} · slug ${p.slug} · /property/${p.slug}`;
}

/**
 * A listing as the UI shows it (`data`, never sent to the model): the formatted fields the dock has
 * always read, plus the raw values the GenUI listing cards need (codes, numbers, address, location).
 */
function propertyCard(p: ListingRow) {
  return {
    id: p.id, slug: p.slug, title: p.title, price: formatRM(p.price), city: p.area?.name ?? p.city ?? "", state: p.state ?? "",
    bedrooms: p.bedrooms, bathrooms: p.bathrooms, propertyType: typeLabel(p.propertyType), listingType: p.listingType,
    builtUpSqft: p.builtUp, tenure: TENURE_LABELS[p.tenure] ?? p.tenure, status: p.status, image: parseList(p.images)[0],
    priceValue: p.price, originalPrice: p.originalPrice, psf: salePsf(p), propertyTypeCode: p.propertyType, tenureCode: p.tenure,
    carParks: p.carParks, address: p.address, areaName: p.area?.name ?? null, projectName: p.project?.name ?? null,
    verification: p.verification, featured: p.featured, latitude: p.latitude, longitude: p.longitude,
  };
}

/** Cards in result order (the first one is the dock's featured card) and the photos of those same listings. */
function cardsAndImages(rows: ListingRow[], page?: { total: number; offset: number }) {
  const items = rows.map(propertyCard);
  const images = items.filter((c) => !!c.image).map((c) => ({ url: c.image as string, alt: c.title }));
  return { data: { kind: "property_cards", items, ...page }, images };
}

/** Areas whose id, slug or name matches — reads accept a partial name ("Jelutong"). */
async function areaIdsFor(ref: string): Promise<string[]> {
  const areas = await db.area.findMany({ where: { OR: [{ id: ref }, { slug: ref }, { name: { contains: ref } }, { slug: { contains: ref.toLowerCase().replace(/\s+/g, "-") } }] }, select: { id: true } });
  if (areas.length === 0) {
    const known = await db.area.findMany({ orderBy: { name: "asc" }, select: { name: true } });
    throw new Error(`No coverage area matches "${ref}". Areas on the platform: ${known.map((a) => a.name).join(", ")}.`);
  }
  return areas.map((a) => a.id);
}

/** Status filter by role: the public sees ACTIVE; agents see other statuses on their own listings; admins see all. */
function statusScope(args: ToolArgs, ctx: ToolContext): Prisma.PropertyWhereInput {
  const raw = argText(args, "status");
  const all = raw?.toUpperCase() === "ALL" || raw?.toUpperCase() === "ANY";
  const status = all ? null : parseChoice(raw, ALLOWED_STATUS, "status", { LIVE: "ACTIVE", PUBLISHED: "ACTIVE", DRAFT: "PENDING", IN_REVIEW: "PENDING" }) ?? "ACTIVE";
  if (status === "ACTIVE") return { status: "ACTIVE" };
  if (ctx.role === "ADMIN") return status ? { status } : {};
  if (ctx.role === "AGENT") return { agentId: ctx.userId, ...(status ? { status } : {}) };
  throw new Error("Only active listings are public — other statuses are not visible to your account.");
}

async function searchWhere(args: ToolArgs, ctx: ToolContext): Promise<{ where: Prisma.PropertyWhereInput; filters: string[]; types: string[]; withoutType: Prisma.PropertyWhereInput }> {
  const and: Prisma.PropertyWhereInput[] = [statusScope(args, ctx)];
  const filters: string[] = [];
  const query = argText(args, "query");
  if (query) {
    and.push({ OR: [{ title: { contains: query } }, { description: { contains: query } }, { address: { contains: query } }, { area: { name: { contains: query } } }, { project: { name: { contains: query } } }] });
    filters.push(`"${query}"`);
  }
  const area = argText(args, "area");
  if (area) { and.push({ areaId: { in: await areaIdsFor(area) } }); filters.push(`area ${area}`); }
  for (const k of ["city", "state"] as const) {
    const v = argText(args, k);
    if (v) { and.push({ [k]: { contains: v } }); filters.push(`${k} ${v}`); }
  }
  for (const field of ["listingType", "tenure"] as const) {
    const v = choiceArg(args, field);
    if (v) { and.push({ [field]: v }); filters.push(v); }
  }
  const types = propertyTypesArg(args.propertyType);
  if (types.length) filters.push(types.map(codeLabel).join(" / "));
  const minPrice = argNumber(args, "minPrice");
  const maxPrice = argNumber(args, "maxPrice");
  if (minPrice !== undefined || maxPrice !== undefined) {
    and.push({ price: { ...(minPrice !== undefined ? { gte: minPrice } : {}), ...(maxPrice !== undefined ? { lte: maxPrice } : {}) } });
    filters.push(`price ${minPrice !== undefined ? formatRM(minPrice) : "any"} – ${maxPrice !== undefined ? formatRM(maxPrice) : "any"}`);
  }
  const minBeds = argNumber(args, "minBedrooms") ?? argNumber(args, "bedrooms");
  const maxBeds = argNumber(args, "maxBedrooms");
  if (minBeds !== undefined || maxBeds !== undefined) {
    and.push({ bedrooms: { ...(minBeds !== undefined ? { gte: Math.round(minBeds) } : {}), ...(maxBeds !== undefined ? { lte: Math.round(maxBeds) } : {}) } });
    filters.push(`bedrooms ${minBeds ?? 0}–${maxBeds ?? "any"}`);
  }
  const typeFilter: Prisma.PropertyWhereInput[] = types.length ? [{ propertyType: types.length === 1 ? types[0] : { in: types } }] : [];
  return { where: { AND: [...and, ...typeFilter] }, filters, types, withoutType: { AND: and } };
}

function sortArg(args: ToolArgs): string {
  return parseChoice(args.sort, Object.keys(SORTS), "sort", SORT_WORDS) ?? "NEWEST";
}

/** Listing visible to this caller: ACTIVE for everyone, any status for admins and for the owning agent. */
async function visibleListing(ref: string, ctx: ToolContext) {
  const listing = await db.property.findFirst({
    where: { OR: [{ id: ref }, { slug: ref }] },
    include: { area: { select: { name: true, slug: true } }, project: { select: { name: true, slug: true } }, agent: { select: { name: true } }, _count: { select: { inquiries: true } } },
  });
  const visible = listing && (listing.status === "ACTIVE" || ctx.role === "ADMIN" || (ctx.role === "AGENT" && listing.agentId === ctx.userId));
  if (!listing || !visible) throw new Error(`Listing "${ref}" not found — search for it first and use the id or slug from the results`);
  return listing;
}

/** The detail facts of property_get's data (GenUI listing-detail / listing-compare; never sent to the model). */
function listingFacts(l: Awaited<ReturnType<typeof visibleListing>>) {
  return {
    furnish: l.furnish, condition: l.condition, occupancy: l.occupancy, maintenanceFee: l.maintenanceFee, floor: l.floor, totalFloors: l.totalFloors,
    landArea: l.landArea, facilities: parseList<string>(l.facilities), areaSlug: l.area?.slug ?? null, projectSlug: l.project?.slug ?? null,
    postedAt: l.postedAt.toISOString(), posted: whenText(l.postedAt),
  };
}

export const propertyReadExecutors: ExecutorMap = {
  async property_search(args, ctx) {
    rejectUnknownArgs(args, SEARCH_ARGS);
    const { where, filters, types, withoutType } = await searchWhere(args, ctx);
    const sort = sortArg(args);
    const take = limitArg(args, 8, 20);
    const skip = Math.max(0, Math.round(argNumber(args, "offset") ?? 0));
    const [total, rows] = await Promise.all([
      db.property.count({ where }),
      db.property.findMany({ where, orderBy: SORTS[sort].orderBy, take, skip, select: LISTING_SELECT }),
    ]);
    const showStatus = argText(args, "status") !== undefined;
    // N11: a high-rise type filter can hide the same kind of home listed under another high-rise type ("apartment" vs serviced residence)
    const siblingTypes = types.some((type) => HIGH_RISE_TYPES.includes(type)) ? HIGH_RISE_TYPES.filter((type) => !types.includes(type)) : [];
    const otherTypes = siblingTypes.length && total < take
      ? (await db.property.groupBy({ by: ["propertyType"], where: { AND: [withoutType, { propertyType: { in: siblingTypes } }] }, _count: { _all: true } }))
      : [];
    const otherTypesNote = otherTypes.length
      ? ` Not included — the same filters also match other high-rise types: ${otherTypes.map((g) => `${g._count._all} ${typeLabel(g.propertyType)}`).join(", ")}. Search again with propertyType "high-rise" (condominium, serviced residence, apartment), a list of types, or no type to include them.`
      : "";
    const head = `Listings${filters.length ? ` matching ${filters.join(", ")}` : ""}, sorted by ${SORTS[sort].label}: ${countText(rows.length, total, "listing(s)")}${skip ? ` (starting at #${skip + 1})` : ""}.`;
    return {
      summary: rows.length ? `${head}${otherTypesNote}\n${rows.map((p, i) => listingLine(p, i + skip, showStatus)).join("\n")}` : `No listings matched${filters.length ? ` ${filters.join(", ")}` : ""}.${otherTypesNote}`,
      ...cardsAndImages(rows, { total, offset: skip }),
      link: "/properties",
    };
  },

  async property_get(args, ctx) {
    rejectUnknownArgs(args, ["id", "slug", "ids", "slugs"]);
    const refs = [argText(args, "id"), argText(args, "slug"), ...(Array.isArray(args.ids) ? args.ids : []), ...(Array.isArray(args.slugs) ? args.slugs : [])]
      .map((r) => (typeof r === "string" ? r.trim() : "")).filter(Boolean);
    if (refs.length === 0) throw new Error("id or slug is required (or ids: [...] to compare up to 5 listings)");
    if (refs.length > 5) throw new Error("Compare at most 5 listings at a time");
    const listings = await Promise.all([...new Set(refs)].map((ref) => visibleListing(ref, ctx)));
    const detail = (l: (typeof listings)[number]) => [
      `"${l.title}" (id ${l.id}, slug ${l.slug}, /property/${l.slug})`,
      `${formatRM(l.price)} ${l.listingType === "RENT" ? "per month (rent)" : "(sale)"}${l.builtUp ? `, ${formatRM(l.price / l.builtUp)} psf` : ""}`,
      `${typeLabel(l.propertyType)}, ${TENURE_LABELS[l.tenure] ?? l.tenure}, ${formatSqft(l.builtUp)} built-up${l.landArea ? `, land ${formatSqft(l.landArea)}` : ""}`,
      `${l.bedrooms} bed / ${l.bathrooms} bath / ${l.carParks} car park(s)${l.floor ? `, floor ${l.floor}${l.totalFloors ? ` of ${l.totalFloors}` : ""}` : ""}`,
      `furnishing ${l.furnish ? labelize(l.furnish) : "—"}, condition ${l.condition ? labelize(l.condition) : "—"}, maintenance ${l.maintenanceFee ? `${formatRM(l.maintenanceFee)}/month` : "—"}`,
      `${l.area?.name ?? "—"}${l.project ? `, project ${l.project.name}` : ""}, ${l.address}, ${l.city ?? ""} ${l.state ?? ""}`.trim(),
      `agent ${l.agent?.name ?? l.agentName ?? "—"}, status ${codeLabel(l.status)}, verification ${codeLabel(l.verification)}${l.featured ? ", featured" : ""}, posted ${whenText(l.postedAt)}`,
      ...(ctx.role === "ADMIN" || l.agentId === ctx.userId ? [`${l.viewCount} view(s), ${l._count.inquiries} enquiry(ies)`] : []),
    ].join("; ");
    const compare = listings.length > 1;
    // N11: the comparison states which is cheaper per sqft, so the answer never reverses two psf figures
    const byPsf = listings.filter((l) => salePsf(l) !== null).sort((a, b) => (salePsf(a) ?? 0) - (salePsf(b) ?? 0));
    const psfRanking = compare && byPsf.length > 1
      ? `\nPrice per sqft, lowest first: ${byPsf.map((l) => `"${l.title}" ${formatPsf(salePsf(l))}`).join("; ")} — "${byPsf[0].title}" is the cheapest per sqft.`
      : "";
    return {
      summary: listings.map(detail).join("\n") + psfRanking,
      data: compare
        ? { kind: "property_compare", item: listings.map((l) => ({ id: l.id, slug: l.slug, title: l.title })), items: listings.map((l) => ({ ...propertyCard(l), ...listingFacts(l) })) }
        : { kind: "property_detail", item: { ...propertyCard(listings[0]), images: parseList(listings[0].images), verification: listings[0].verification, agent: listings[0].agent?.name ?? listings[0].agentName, area: listings[0].area?.name, ...listingFacts(listings[0]) } },
      table: compare
        ? {
          columns: ["", ...listings.map((l) => l.title)],
          rows: [
            ["Price", ...listings.map((l) => formatRM(l.price))],
            ["PSF", ...listings.map((l) => (l.builtUp ? formatRM(l.price / l.builtUp) : "—"))],
            ["Type", ...listings.map((l) => typeLabel(l.propertyType))],
            ["Tenure", ...listings.map((l) => TENURE_LABELS[l.tenure] ?? l.tenure)],
            ["Built-up", ...listings.map((l) => formatSqft(l.builtUp))],
            ["Bed / bath", ...listings.map((l) => `${l.bedrooms} / ${l.bathrooms}`)],
            ["Area", ...listings.map((l) => l.area?.name ?? "—")],
          ],
        }
        : undefined,
      images: compare ? undefined : parseList(listings[0].images).slice(0, 3).map((url) => ({ url, alt: listings[0].title })),
      link: `/property/${listings[0].slug}`,
    };
  },

  async my_listings(args, ctx) {
    if (ctx.role !== "AGENT") throw new Error("This shows an agent's own listings — it is only available in the agent portal");
    rejectUnknownArgs(args, ["status", "listingType", "propertyType", "query", "sort", "limit"]);
    const raw = argText(args, "status");
    const status = !raw || ["ALL", "ANY"].includes(raw.toUpperCase()) ? null : parseChoice(raw, ALLOWED_STATUS, "status", { LIVE: "ACTIVE", PUBLISHED: "ACTIVE" });
    const where: Prisma.PropertyWhereInput = { agentId: ctx.userId };
    const and: Prisma.PropertyWhereInput[] = [];
    if (status) and.push({ status });
    for (const field of ["listingType", "propertyType"] as const) {
      const v = choiceArg(args, field);
      if (v) and.push({ [field]: v });
    }
    const query = argText(args, "query");
    if (query) and.push({ OR: [{ title: { contains: query } }, { address: { contains: query } }] });
    const filtered: Prisma.PropertyWhereInput = { ...where, AND: and };
    const sortKey = parseChoice(args.sort, [...Object.keys(SORTS), "ENQUIRIES"], "sort", { ...SORT_WORDS, MOST_ENQUIRIES: "ENQUIRIES" }) ?? "NEWEST";
    const orderBy = sortKey === "ENQUIRIES" ? [{ inquiries: { _count: "desc" as const } }] : SORTS[sortKey].orderBy;
    const take = limitArg(args, 10, 30);
    const [byStatus, total, rows] = await Promise.all([
      db.property.groupBy({ by: ["status"], where, _count: { _all: true } }),
      db.property.count({ where: filtered }),
      db.property.findMany({ where: filtered, orderBy, take, select: { ...LISTING_SELECT, _count: { select: { inquiries: true, appointments: true } } } }),
    ]);
    const owned = byStatus.reduce((n, g) => n + g._count._all, 0);
    const statusLine = byStatus.map((g) => `${g._count._all} ${codeLabel(g.status)}`).join(", ");
    const lines = rows.map((p, i) => `${listingLine(p, i, true)} · ${p.viewCount} view(s), ${p._count.inquiries} enquiry(ies), ${p._count.appointments} viewing request(s)`);
    return {
      summary: `You own ${owned} listing(s)${statusLine ? ` (${statusLine})` : ""}. ${status || and.length > 0 ? "Matching the filter" : "Listed"}, sorted by ${sortKey === "ENQUIRIES" ? "most enquiries first" : SORTS[sortKey].label}: ${countText(rows.length, total, "listing(s)")}.${lines.length ? `\n${lines.join("\n")}` : ""}`,
      data: { kind: "property_cards", items: rows.map((p) => ({ ...propertyCard(p), views: p.viewCount, enquiries: p._count.inquiries, viewings: p._count.appointments })), total, offset: 0 },
      table: rows.length ? { columns: ["Listing", "Status", "Price", "Views", "Enquiries"], rows: rows.map((p) => [p.title, codeLabel(p.status), formatRM(p.price), p.viewCount, p._count.inquiries]) } : undefined,
      link: "/agent/listings",
    };
  },

  async saved_properties_list(args, ctx) {
    const take = limitArg(args, 10, 30);
    const [total, items] = await Promise.all([
      db.savedProperty.count({ where: { userId: ctx.userId } }),
      db.savedProperty.findMany({ where: { userId: ctx.userId }, orderBy: { createdAt: "desc" }, take, include: { property: { select: LISTING_SELECT } } }),
    ]);
    return {
      summary: items.length ? `Your saved listings, newest saved first: ${countText(items.length, total, "listing(s)")}.\n${items.map((s, i) => listingLine(s.property, i, s.property.status !== "ACTIVE")).join("\n")}` : "You have no saved listings.",
      ...cardsAndImages(items.map((s) => s.property), { total, offset: 0 }),
      link: "/account/saved-properties",
    };
  },
};
