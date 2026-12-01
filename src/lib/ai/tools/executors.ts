/**
 * AI tool executors — the single read/write layer the chat assistant uses to
 * interact with the platform. Every tool declares its permission catalog ID
 * (enforced by gate.ts) and scopes data by the caller's role:
 *   ADMIN -> platform-wide; AGENT -> own business data; USER -> own + public.
 *
 * Tool outputs are structured: `summary` goes back to the LLM, `data` (cards /
 * tables / images) is rendered by the chat UI, never shown as raw JSON by
 * default (raw payloads stay in ChatMessage.meta and SystemLog for audit).
 */
import { db } from "@/lib/db";
import { runAgent, runWorkflow, runOneSourceCheck } from "@/lib/automation/engine";
import { resolveApproval } from "@/lib/approvals";
import { slugify } from "@/lib/listing-fields";

export type ActorRole = "ADMIN" | "AGENT" | "USER";

export type ToolContext = {
  userId: string;
  userName: string;
  role: ActorRole;
};

export type ToolResult = {
  summary: string; // what the LLM sees (compact, factual)
  data?: unknown; // what the UI renders (cards/tables) — optional
  table?: { columns: string[]; rows: (string | number)[][] };
  images?: { url: string; alt: string }[];
  link?: string; // deep link for the UI ("Open ...")
};

export type ToolArgs = Record<string, unknown>;

function str(args: ToolArgs, key: string): string | undefined {
  const v = args[key];
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}
function num(args: ToolArgs, key: string): number | undefined {
  const v = Number(args[key]);
  return Number.isFinite(v) ? v : undefined;
}

function fmtRM(v: number): string {
  return `RM ${Math.round(v).toLocaleString("en-MY")}`;
}

// ---------------------------------------------------------------------------
// Executors
// ---------------------------------------------------------------------------

/** Resolve a copilot by its key OR display name (models sometimes pass the name). */
async function resolveCopilot(keyOrName: string) {
  const agent = await db.aiAgent.findUnique({ where: { key: keyOrName } });
  if (agent) return agent;
  const needle = keyOrName.toLowerCase();
  const all = await db.aiAgent.findMany();
  return (
    all.find((a) => a.key.toLowerCase() === needle) ??
    all.find((a) => a.name.toLowerCase() === needle) ??
    all.find((a) => a.key.toLowerCase().includes(needle)) ??
    all.find((a) => a.name.toLowerCase().includes(needle)) ??
    null
  );
}

/** Resolve a workflow by id OR name. */
async function resolveWorkflow(idOrName: string) {
  const wf = await db.workflow.findUnique({ where: { id: idOrName } });
  if (wf) return wf;
  const needle = idOrName.toLowerCase();
  const all = await db.workflow.findMany();
  return all.find((w) => w.name.toLowerCase() === needle) ?? all.find((w) => w.name.toLowerCase().includes(needle)) ?? null;
}

const EXECUTORS: Record<string, (args: ToolArgs, ctx: ToolContext) => Promise<ToolResult>> = {
  // ---- Reads: properties ----
  async property_search(args) {
    const take = Math.min(8, Math.max(1, num(args, "limit") ?? 5));
    const where: Record<string, unknown> = { status: "ACTIVE" };
    const city = str(args, "city");
    if (city) where.city = { contains: city };
    const query = str(args, "query");
    if (query) where.OR = [{ title: { contains: query } }, { description: { contains: query } }, { address: { contains: query } }];
    const minPrice = num(args, "minPrice");
    const maxPrice = num(args, "maxPrice");
    if (minPrice || maxPrice) where.price = { ...(minPrice ? { gte: minPrice } : {}), ...(maxPrice ? { lte: maxPrice } : {}) };
    const bedrooms = num(args, "bedrooms");
    if (bedrooms) where.bedrooms = { gte: Math.round(bedrooms) };
    const listingType = str(args, "listingType");
    if (listingType === "SALE" || listingType === "RENT") where.listingType = listingType;
    const props = await db.property.findMany({
      where,
      orderBy: { postedAt: "desc" },
      take,
      select: { id: true, slug: true, title: true, price: true, city: true, state: true, bedrooms: true, bathrooms: true, propertyType: true, listingType: true, images: true, builtUp: true, tenure: true },
    });
    const cards = props.map((p) => {
      let image: string | undefined;
      try {
        const arr = JSON.parse(p.images) as string[];
        image = Array.isArray(arr) && arr.length > 0 ? arr[0] : undefined;
      } catch { /* ignore */ }
      return { id: p.id, slug: p.slug, title: p.title, price: fmtRM(p.price), city: p.city ?? "", state: p.state ?? "", bedrooms: p.bedrooms, bathrooms: p.bathrooms, propertyType: p.propertyType, listingType: p.listingType, builtUpSqft: p.builtUp, tenure: p.tenure, image };
    });
    return {
      summary: props.length
        ? `Found ${props.length} matching listing(s): ${props.map((p) => `${p.title} (${fmtRM(p.price)}, ${p.city ?? "—"})`).join("; ")}.`
        : "No active listings matched the filters.",
      data: { kind: "property_cards", items: cards },
      images: cards.map((c) => ({ url: c.image, alt: c.title })).filter((i) => !!i.url),
      link: "/properties",
    };
  },

  async property_get(args) {
    const idOrSlug = str(args, "id") ?? str(args, "slug");
    if (!idOrSlug) throw new Error("id or slug is required");
    const p = await db.property.findFirst({
      where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] },
      include: { area: { select: { name: true } }, agent: { select: { name: true } } },
    });
    if (!p) throw new Error(`Listing "${idOrSlug}" not found`);
    let images: string[] = [];
    try { images = JSON.parse(p.images) as string[]; } catch { /* ignore */ }
    return {
      summary: `"${p.title}" — ${fmtRM(p.price)} (${p.listingType}), ${p.bedrooms} bed / ${p.bathrooms} bath, ${p.builtUp} sqft, ${p.propertyType}, ${p.city ?? "—"}, status ${p.status}, verification ${p.verification}.`,
      data: { kind: "property_detail", item: { id: p.id, slug: p.slug, title: p.title, price: fmtRM(p.price), city: p.city, state: p.state, bedrooms: p.bedrooms, bathrooms: p.bathrooms, propertyType: p.propertyType, listingType: p.listingType, builtUpSqft: p.builtUp, tenure: p.tenure, status: p.status, verification: p.verification, agent: p.agent?.name ?? p.agentName, area: p.area?.name } },
      images: images.slice(0, 3).map((url) => ({ url, alt: p.title })),
      link: `/property/${p.slug}`,
    };
  },

  // ---- Reads: market data ----
  async transactions_summary(args) {
    const year = num(args, "year");
    const where: Record<string, unknown> = {};
    if (year) where.date = { gte: new Date(`${year}-01-01`), lt: new Date(`${year + 1}-01-01`) };
    const propertyType = str(args, "propertyType");
    if (propertyType) where.propertyType = { contains: propertyType };
    const [total, avg] = await Promise.all([
      db.transaction.count({ where }),
      db.transaction.aggregate({ where, _avg: { price: true, psf: true }, _max: { price: true }, _min: { price: true } }),
    ]);
    const byType = await db.transaction.groupBy({ by: ["propertyType"], where, _count: { _all: true }, _avg: { price: true }, take: 8 });
    return {
      summary: `${total} transaction record(s)${year ? ` in ${year}` : ""}. Average price ${avg._avg.price ? fmtRM(avg._avg.price) : "—"}, average PSF ${avg._avg.psf ? `RM ${avg._avg.psf.toFixed(0)}` : "—"}.`,
      data: { kind: "summary", item: { count: total, avgPrice: avg._avg.price, avgPsf: avg._avg.psf } },
      table: byType.length
        ? { columns: ["Property type", "Count", "Avg price"], rows: byType.map((t) => [t.propertyType, t._count._all, fmtRM(t._avg.price ?? 0)]) }
        : undefined,
      link: "/admin/transactions",
    };
  },

  async market_stats_get(args) {
    const stats = await db.marketStatistic.findMany({
      where: num(args, "year") ? { year: Math.round(num(args, "year")!) } : undefined,
      orderBy: { year: "desc" },
      take: 8,
      include: { area: { select: { name: true } } },
    });
    return {
      summary: stats.length
        ? `Market statistics: ${stats.map((s) => `${s.area?.name ?? s.areaId} ${s.year}: median ${fmtRM(s.medianPrice)} (${s.volume ?? 0} txns)`).join("; ")}.`
        : "No market statistics recorded yet.",
      data: { kind: "summary", item: stats.map((s) => ({ area: s.area?.name, year: s.year, medianPrice: s.medianPrice, volume: s.volume })) },
      link: "/admin/market-data",
    };
  },

  async bank_rates_get() {
    const banks = await db.bank.findMany({ take: 8, select: { name: true, code: true, products: { where: { active: true }, take: 3, orderBy: { minRate: "asc" }, select: { name: true, minRate: true, maxRate: true, type: true } } } });
    const rows: (string | number)[][] = [];
    for (const b of banks) for (const p of b.products) rows.push([b.name, p.name, p.type, `${p.minRate}% - ${p.maxRate}%`]);
    return {
      summary: rows.length ? `Home loan products (lowest first): ${rows.slice(0, 6).map((r) => `${r[0]} ${r[1]} ${r[3]}`).join("; ")}.` : "No loan products recorded.",
      table: rows.length ? { columns: ["Bank", "Product", "Type", "Rate"], rows } : undefined,
      link: "/home-loan",
    };
  },

  async areas_list() {
    const areas = await db.area.findMany({ orderBy: { name: "asc" }, take: 15, select: { name: true, state: true, _count: { select: { properties: true } } } });
    return {
      summary: areas.length ? `Areas: ${areas.map((a) => `${a.name} (${a._count.properties} listings)`).join(", ")}.` : "No areas recorded.",
      table: { columns: ["Area", "State", "Listings"], rows: areas.map((a) => [a.name, a.state ?? "—", a._count.properties]) },
      link: "/areas",
    };
  },

  async project_search(args) {
    const query = str(args, "query");
    const projects = await db.project.findMany({
      where: query ? { OR: [{ name: { contains: query } }, { developer: { contains: query } }] } : undefined,
      orderBy: { createdAt: "desc" },
      take: Math.min(8, num(args, "limit") ?? 5),
      select: { id: true, name: true, developer: true, city: true, state: true, status: true, priceFrom: true },
    });
    return {
      summary: projects.length ? `Projects: ${projects.map((p) => `${p.name} by ${p.developer} (${p.city ?? "—"}, ${p.status})`).join("; ")}.` : "No matching projects.",
      data: { kind: "summary", item: projects },
      link: "/projects",
    };
  },

  // ---- Reads: content (admin) ----
  async blog_list(_args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const posts = await db.blogPost.findMany({ orderBy: { updatedAt: "desc" }, take: 8, select: { title: true, status: true, author: true, updatedAt: true } });
    return {
      summary: posts.length ? `Recent blog posts: ${posts.map((p) => `${p.title} [${p.status}]`).join("; ")}.` : "No blog posts yet.",
      table: { columns: ["Title", "Status", "Author"], rows: posts.map((p) => [p.title, p.status, p.author]) },
      link: "/admin/blog",
    };
  },

  async news_list(_args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const news = await db.newsArticle.findMany({ orderBy: { createdAt: "desc" }, take: 8, select: { title: true, status: true, publisher: true, createdAt: true } });
    return {
      summary: news.length ? `Recent news: ${news.map((n) => `${n.title} [${n.status}]`).join("; ")}.` : "No news yet.",
      table: { columns: ["Title", "Status", "Publisher"], rows: news.map((n) => [n.title, n.status, n.publisher]) },
      link: "/admin/news",
    };
  },

  // ---- Reads: business data (role-scoped) ----
  async enquiries_list(_args, ctx) {
    const where = ctx.role === "ADMIN" ? {} : ctx.role === "AGENT" ? { agentId: ctx.userId } : { userId: ctx.userId };
    const items = await db.inquiry.findMany({ where, orderBy: { createdAt: "desc" }, take: 8, select: { id: true, name: true, type: true, status: true, message: true, createdAt: true, property: { select: { title: true } } } });
    return {
      summary: items.length ? `${items.length} recent enquiry(ies): ${items.map((i) => `${i.type} from ${i.name} [${i.status}]`).join("; ")}.` : "No enquiries.",
      table: { columns: ["Type", "From", "Status", "Listing", "Received"], rows: items.map((i) => [i.type, i.name, i.status, i.property?.title ?? "—", i.createdAt.toISOString().slice(0, 10)]) },
      link: ctx.role === "ADMIN" ? "/admin/enquiries" : ctx.role === "AGENT" ? "/agent/enquiries" : "/account/enquiries",
    };
  },

  async appointments_list(_args, ctx) {
    const where = ctx.role === "ADMIN" ? {} : ctx.role === "AGENT" ? { agentId: ctx.userId } : { userId: ctx.userId };
    const items = await db.appointment.findMany({ where, orderBy: { preferredAt: "desc" }, take: 8, select: { id: true, name: true, preferredAt: true, status: true, property: { select: { title: true } } } });
    return {
      summary: items.length ? `${items.length} viewing request(s): ${items.map((a) => `${a.property.title} — ${a.name} ${a.status}`).join("; ")}.` : "No viewing requests.",
      table: { columns: ["Listing", "Requester", "Preferred at", "Status"], rows: items.map((a) => [a.property.title, a.name, a.preferredAt.toISOString().slice(0, 16).replace("T", " "), a.status]) },
      link: ctx.role === "AGENT" ? "/agent/appointments" : ctx.role === "ADMIN" ? "/admin/enquiries" : "/account/viewings",
    };
  },

  async leads_list(_args, ctx) {
    if (ctx.role === "USER") throw new Error("Leads are agent-only data");
    const where = ctx.role === "AGENT" ? { agentId: ctx.userId } : {};
    const items = await db.lead.findMany({ where, orderBy: { updatedAt: "desc" }, take: 8, select: { id: true, name: true, status: true, source: true, interest: true, updatedAt: true } });
    return {
      summary: items.length ? `${items.length} lead(s): ${items.map((l) => `${l.name} [${l.status}]`).join("; ")}.` : "No leads yet.",
      table: { columns: ["Name", "Status", "Source", "Interest"], rows: items.map((l) => [l.name, l.status, l.source, l.interest ?? "—"]) },
      link: "/agent/leads",
    };
  },

  async saved_properties_list(_args, ctx) {
    const items = await db.savedProperty.findMany({ where: { userId: ctx.userId }, orderBy: { createdAt: "desc" }, take: 8, include: { property: { select: { title: true, price: true, slug: true } } } });
    return {
      summary: items.length ? `Saved listings: ${items.map((s) => `${s.property.title} (${fmtRM(s.property.price)})`).join("; ")}.` : "You have no saved listings.",
      data: { kind: "summary", item: items.map((s) => ({ title: s.property.title, price: fmtRM(s.property.price), slug: s.property.slug })) },
      link: "/account/saved-properties",
    };
  },

  // ---- Reads: admin system ----
  async users_list(_args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const [total, byRole] = await Promise.all([
      db.user.count(),
      db.user.groupBy({ by: ["role"], _count: { _all: true } }),
    ]);
    const recent = await db.user.findMany({ orderBy: { createdAt: "desc" }, take: 6, select: { name: true, email: true, role: true, status: true, createdAt: true } });
    return {
      summary: `${total} user account(s): ${byRole.map((r) => `${r._count._all} ${r.role}`).join(", ")}. Newest: ${recent.map((u) => `${u.name} (${u.role})`).join(", ")}.`,
      table: { columns: ["Name", "Role", "Status", "Joined"], rows: recent.map((u) => [u.name, u.role, u.status, u.createdAt.toISOString().slice(0, 10)]) },
      link: "/admin/users",
    };
  },

  async ai_config_read(_args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const [providers, agents, usageAgg, pending] = await Promise.all([
      db.setting.findMany({ where: { key: { in: ["aiProvider", "aiModel", "aiNetworkAccess"] } }, select: { key: true, value: true } }),
      db.aiAgent.findMany({ orderBy: { costUsd: "desc" }, take: 8, select: { name: true, status: true, costUsd: true, tokensUsed: true, runCount: true, lastError: true } }),
      db.aiUsageLog.aggregate({ _sum: { totalTokens: true, costUsd: true }, _count: { _all: true } }),
      db.approval.count({ where: { status: "PENDING" } }),
    ]);
    const cfg = Object.fromEntries(providers.map((p) => [p.key, p.value]));
    return {
      summary: `AI provider: ${cfg.aiProvider ?? "default"}, model: ${cfg.aiModel ?? "—"}, network access: ${cfg.aiNetworkAccess ?? "false"}. Ledger: ${usageAgg._count._all} call(s), ${usageAgg._sum.totalTokens ?? 0} tokens, $${(usageAgg._sum.costUsd ?? 0).toFixed(4)}. Copilots: ${agents.map((a) => `${a.name}[${a.status}]`).join(", ")}. Pending approvals: ${pending}.`,
      table: { columns: ["Copilot", "Status", "Runs", "Cost"], rows: agents.map((a) => [a.name, a.lastError ? `${a.status} — ${a.lastError.slice(0, 60)}` : a.status, a.runCount, `$${a.costUsd.toFixed(2)}`]) },
      link: "/admin/ai",
    };
  },

  async approvals_list(_args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const pending = await db.approval.findMany({ where: { status: "PENDING" }, orderBy: { requestedAt: "asc" }, take: 8, select: { id: true, type: true, title: true, submittedBy: true, requestedAt: true } });
    const count = await db.approval.count({ where: { status: "PENDING" } });
    return {
      summary: `${count} pending approval(s). Oldest first: ${pending.map((a) => `${a.type}: ${a.title}`).join("; ") || "queue empty"}.`,
      table: pending.length ? { columns: ["Type", "Title", "Submitted by"], rows: pending.map((a) => [a.type, a.title, a.submittedBy]) } : undefined,
      link: "/admin/approvals",
    };
  },

  async sources_list(_args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const sources = await db.researchSource.findMany({ orderBy: { name: "asc" }, take: 15, select: { name: true, type: true, status: true, accessLevel: true, recordsCollected: true } });
    return {
      summary: `${sources.length} research source(s): ${sources.map((s) => `${s.name}[${s.status}]`).join(", ")}.`,
      table: { columns: ["Source", "Type", "Access", "Status", "Records"], rows: sources.map((s) => [s.name, s.type, s.accessLevel, s.status, s.recordsCollected]) },
      link: "/admin/sources",
    };
  },

  async logs_read(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const level = str(args, "level");
    const logs = await db.systemLog.findMany({
      where: level && ["INFO", "WARN", "ERROR", "AUDIT"].includes(level) ? { level } : undefined,
      orderBy: { createdAt: "desc" },
      take: Math.min(20, num(args, "limit") ?? 10),
      select: { level: true, source: true, message: true, createdAt: true },
    });
    return {
      summary: logs.length ? `Last ${logs.length} log entr(ies): ${logs.slice(0, 5).map((l) => `[${l.level}] ${l.source}: ${l.message.slice(0, 80)}`).join(" | ")}.` : "No logs.",
      table: { columns: ["Level", "Source", "Message", "When"], rows: logs.map((l) => [l.level, l.source, l.message.slice(0, 100), l.createdAt.toISOString().slice(0, 16).replace("T", " ")]) },
      link: "/admin/logs",
    };
  },

  async api_platform_read(_args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const [keys, subs, reqs24h] = await Promise.all([
      db.apiKey.count({ where: { revokedAt: null } }),
      db.apiSubscription.count({ where: { status: "ACTIVE" } }),
      db.apiRequestLog.count({ where: { createdAt: { gte: new Date(Date.now() - 24 * 3600 * 1000) } } }),
    ]);
    return {
      summary: `API platform: ${keys} active key(s), ${subs} active subscription(s), ${reqs24h} request(s) in the last 24h.`,
      link: "/admin/api-keys",
    };
  },

  async settings_read(_args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const rows = await db.setting.findMany({ orderBy: { key: "asc" }, select: { key: true, value: true, group: true } });
    const visible = rows.filter((r) => !/key|secret|token|cache/i.test(r.key)).slice(0, 25);
    return {
      summary: `${rows.length} setting(s) configured (${rows.map((r) => r.group).filter((g, i, a) => a.indexOf(g) === i).join(", ")}). Non-secret values: ${visible.map((r) => `${r.key}=${r.value.slice(0, 40)}`).join("; ")}.`,
      link: "/admin/settings",
    };
  },

  // ---- Writes ----
  async property_create_draft(args, ctx) {
    if (ctx.role === "USER") throw new Error("Listing creation is agent/admin only");
    const title = str(args, "title");
    const price = num(args, "price");
    if (!title || !price) throw new Error("title and price are required");
    const propertyType = str(args, "propertyType") ?? "CONDOMINIUM";
    const areaName = str(args, "area");
    const area = areaName ? await db.area.findFirst({ where: { name: { contains: areaName } } }) : null;
    let slug = slugify(title) || `listing-${Date.now()}`;
    if (await db.property.findUnique({ where: { slug } })) slug = `${slug}-${Date.now().toString(36)}`;
    const created = await db.property.create({
      data: {
        slug, title,
        description: str(args, "description") ?? "Draft created by the AI assistant — details pending completion.",
        listingType: str(args, "listingType") === "RENT" ? "RENT" : "SALE",
        propertyType,
        price,
        areaId: area?.id,
        address: str(args, "address") ?? (areaName ?? "To be confirmed"),
        city: str(args, "city") ?? area?.city ?? undefined,
        state: str(args, "state") ?? area?.state ?? undefined,
        bedrooms: Math.max(0, Math.round(num(args, "bedrooms") ?? 0)),
        bathrooms: Math.max(0, Math.round(num(args, "bathrooms") ?? 0)),
        carParks: Math.max(0, Math.round(num(args, "carParks") ?? 0)),
        builtUp: num(args, "builtUp") ?? 0,
        tenure: str(args, "tenure") ?? "FREEHOLD",
        agentId: ctx.role === "AGENT" ? ctx.userId : (ctx.role === "ADMIN" ? null : undefined),
        agentName: ctx.role === "AGENT" ? ctx.userName : undefined,
        agentPhone: ctx.role === "AGENT" ? (await db.user.findUnique({ where: { id: ctx.userId }, select: { phone: true } }))?.phone ?? undefined : undefined,
        status: "PENDING",
        verification: "AGENT_SUBMITTED",
        source: ctx.role === "AGENT" ? "AGENT_SUBMIT" : "ADMIN",
      },
    });
    return {
      summary: `Created listing draft "${created.title}" (${fmtRM(created.price)}) with status PENDING — visible to admins for review; publish it from the listings page when ready.`,
      data: { kind: "summary", item: { id: created.id, title: created.title, price: fmtRM(created.price), status: created.status } },
      link: ctx.role === "AGENT" ? `/agent/listings` : "/admin/properties",
    };
  },

  async property_update(args, ctx) {
    const id = str(args, "id") ?? str(args, "slug");
    if (!id) throw new Error("id or slug is required");
    const p = await db.property.findFirst({ where: { OR: [{ id }, { slug: id }] } });
    if (!p) throw new Error("Listing not found");
    if (ctx.role === "AGENT" && p.agentId !== ctx.userId) throw new Error("You can only update your own listings");
    if (ctx.role === "USER") throw new Error("Users cannot update listings");
    const data: Record<string, unknown> = {};
    const price = num(args, "price");
    if (price) { data.price = price; data.priceHistory = JSON.stringify([{ price: p.price, date: new Date().toISOString() }, ...safeParseArr(p.priceHistory).slice(0, 9)]); }
    const description = str(args, "description");
    if (description) data.description = description;
    const allowedStatus = ["ACTIVE", "INACTIVE", "PENDING", "SOLD", "RENTED"];
    const status = str(args, "status");
    if (status && allowedStatus.includes(status) && ctx.role === "ADMIN") data.status = status;
    if (Object.keys(data).length === 0) throw new Error("Nothing to update — pass price, description or status");
    await db.property.update({ where: { id: p.id }, data });
    return {
      summary: `Updated listing "${p.title}": ${Object.keys(data).join(", ")}.`,
      data: { kind: "summary", item: { id: p.id, title: p.title, updated: Object.keys(data) } },
      link: "/admin/properties",
    };
  },

  async blog_create_draft(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const title = str(args, "title");
    const content = str(args, "content");
    if (!title || !content) throw new Error("title and content are required");
    let slug = slugify(title) || `post-${Date.now()}`;
    if (await db.blogPost.findUnique({ where: { slug } })) slug = `${slug}-${Date.now().toString(36)}`;
    const excerpt = str(args, "excerpt") ?? content.slice(0, 150);
    const created = await db.blogPost.create({
      data: {
        slug, title, excerpt: excerpt.slice(0, 300), content,
        category: "Malaysia Property Market",
        tags: JSON.stringify(str(args, "tags")?.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 5) ?? []),
        author: `${ctx.userName} (AI assistant)`,
        status: "IN_REVIEW",
        version: 1,
        seoTitle: title.slice(0, 60),
        seoDescription: excerpt.slice(0, 155),
        readingMinutes: Math.max(2, Math.round(content.split(/\s+/).length / 200)),
        references: "[]",
        relatedAreas: "[]",
      },
    });
    await db.approval.create({ data: { type: "BLOG", refId: created.id, title: created.title, summary: created.excerpt.slice(0, 200), submittedBy: "ai_chat", source: "AI_AGENT", status: "PENDING" } });
    return {
      summary: `Blog draft "${created.title}" created (IN_REVIEW) and queued in the Approval Center — it publishes only after an admin approves it.`,
      data: { kind: "summary", item: { id: created.id, title: created.title } },
      link: "/admin/approvals",
    };
  },

  async news_create_draft(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const title = str(args, "title");
    const summaryText = str(args, "summary");
    if (!title || !summaryText) throw new Error("title and summary are required");
    let slug = slugify(title) || `news-${Date.now()}`;
    if (await db.newsArticle.findUnique({ where: { slug } })) slug = `${slug}-${Date.now().toString(36)}`;
    const created = await db.newsArticle.create({
      data: {
        slug, title, summary: summaryText.slice(0, 400),
        content: str(args, "content") ?? "AI-assisted draft awaiting editorial verification.",
        publisher: str(args, "publisher") ?? "RumahIQ Desk",
        category: ["MARKET", "POLICY", "FINANCING", "INFRASTRUCTURE", "INDUSTRY", "LEGAL"].includes(str(args, "category") ?? "") ? str(args, "category")! : "MARKET",
        aiSummary: true,
        relatedAreas: "[]",
        relatedCategories: "[]",
        status: "PENDING",
        publishedAt: new Date(),
      },
    });
    await db.approval.create({ data: { type: "NEWS", refId: created.id, title: created.title, summary: created.summary.slice(0, 200), submittedBy: "ai_chat", source: "AI_AGENT", status: "PENDING" } });
    return {
      summary: `News draft "${created.title}" created (PENDING) and queued in the Approval Center.`,
      data: { kind: "summary", item: { id: created.id, title: created.title } },
      link: "/admin/approvals",
    };
  },

  async enquiry_reply(args, ctx) {
    const inquiryId = str(args, "inquiryId");
    const body = str(args, "message");
    if (!inquiryId || !body) throw new Error("inquiryId and message are required");
    const inquiry = await db.inquiry.findUnique({ where: { id: inquiryId }, include: { property: { select: { title: true } } } });
    if (!inquiry) throw new Error("Enquiry not found");
    if (ctx.role === "AGENT" && inquiry.agentId !== ctx.userId) throw new Error("You can only reply to enquiries directed to you");
    if (ctx.role === "USER" && inquiry.userId !== ctx.userId) throw new Error("You can only reply within your own enquiries");
    await db.inquiryMessage.create({ data: { inquiryId, authorId: ctx.userId, authorRole: ctx.role, authorName: ctx.userName, body } });
    await db.inquiry.update({ where: { id: inquiryId }, data: { status: inquiry.status === "NEW" ? "IN_PROGRESS" : inquiry.status } });
    return {
      summary: `Reply sent to enquiry from ${inquiry.name}${inquiry.property ? ` about "${inquiry.property.title}"` : ""}.`,
      link: ctx.role === "ADMIN" ? "/admin/enquiries" : ctx.role === "AGENT" ? "/agent/enquiries" : "/account/enquiries",
    };
  },

  async lead_write(args, ctx) {
    if (ctx.role === "USER") throw new Error("Leads are agent-only data");
    const id = str(args, "id");
    const name = str(args, "name");
    if (id) {
      const lead = await db.lead.findUnique({ where: { id } });
      if (!lead) throw new Error("Lead not found");
      if (ctx.role === "AGENT" && lead.agentId !== ctx.userId) throw new Error("You can only update your own leads");
      const status = str(args, "status");
      if (status && !["NEW", "CONTACTED", "QUALIFIED", "CONVERTED", "LOST"].includes(status)) throw new Error("Invalid lead status");
      await db.lead.update({
        where: { id },
        data: {
          ...(name ? { name } : {}),
          ...(str(args, "phone") ? { phone: str(args, "phone") } : {}),
          ...(str(args, "email") ? { email: str(args, "email") } : {}),
          ...(str(args, "notes") ? { notes: str(args, "notes") } : {}),
          ...(str(args, "interest") ? { interest: str(args, "interest") } : {}),
          ...(status ? { status } : {}),
        },
      });
      return { summary: `Lead "${lead.name}" updated${status ? ` → ${status}` : ""}.`, link: "/agent/leads" };
    }
    if (!name) throw new Error("name is required to create a lead");
    const created = await db.lead.create({
      data: {
        agentId: ctx.role === "AGENT" ? ctx.userId : (await db.user.findFirst({ where: { role: "ADMIN" }, select: { id: true } }))!.id,
        name,
        phone: str(args, "phone"),
        email: str(args, "email"),
        interest: str(args, "interest"),
        notes: str(args, "notes"),
        source: ["MANUAL", "WALK_IN", "REFERRAL", "PORTAL", "OTHER"].includes(str(args, "source") ?? "") ? str(args, "source")! : "MANUAL",
      },
    });
    return { summary: `Lead "${created.name}" created.`, link: "/agent/leads" };
  },

  async appointment_create(args, ctx) {
    if (ctx.role === "USER") throw new Error("Users book viewings from the listing page");
    const propertyId = str(args, "propertyId") ?? str(args, "propertySlug");
    const preferredAt = str(args, "preferredAt");
    if (!propertyId || !preferredAt) throw new Error("propertyId and preferredAt (ISO date) are required");
    const property = await db.property.findFirst({ where: { OR: [{ id: propertyId }, { slug: propertyId }] } });
    if (!property) throw new Error("Listing not found");
    const when = new Date(preferredAt);
    if (Number.isNaN(when.getTime())) throw new Error("preferredAt must be a valid date");
    const created = await db.appointment.create({
      data: {
        propertyId: property.id,
        agentId: property.agentId ?? (await db.user.findFirst({ where: { role: "ADMIN" }, select: { id: true } }))!.id,
        userId: ctx.userId,
        name: str(args, "guestName") ?? ctx.userName,
        email: str(args, "guestEmail") ?? (await db.user.findUnique({ where: { id: ctx.userId }, select: { email: true } }))!.email,
        phone: str(args, "guestPhone"),
        preferredAt: when,
        note: str(args, "note"),
        status: "REQUESTED",
      },
    });
    return { summary: `Viewing request for "${property.title}" on ${when.toISOString().slice(0, 16).replace("T", " ")} created (status REQUESTED).`, link: "/agent/appointments" };
  },

  async appointment_update(args, ctx) {
    const id = str(args, "id");
    const status = str(args, "status");
    if (!id || !status) throw new Error("id and status are required");
    if (!["REQUESTED", "SCHEDULED", "COMPLETED", "CANCELLED", "DECLINED"].includes(status)) throw new Error("Invalid appointment status");
    const appt = await db.appointment.findUnique({ where: { id } });
    if (!appt) throw new Error("Appointment not found");
    if (ctx.role === "AGENT" && appt.agentId !== ctx.userId) throw new Error("You can only update your own viewing requests");
    if (ctx.role === "USER" && appt.userId !== ctx.userId) throw new Error("You can only update your own viewing requests");
    await db.appointment.update({ where: { id }, data: { status, respondedAt: new Date() } });
    return { summary: `Viewing request for "${appt.name}" updated → ${status}.`, link: "/agent/appointments" };
  },

  async notification_send(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const title = str(args, "title");
    const body = str(args, "body");
    if (!title) throw new Error("title is required");
    const role = str(args, "role");
    const where = role && ["USER", "AGENT", "ADMIN"].includes(role) ? { role } : {};
    const users = await db.user.findMany({ where, select: { id: true }, take: 500 });
    await db.notification.createMany({ data: users.map((u) => ({ userId: u.id, type: "SYSTEM", title: title.slice(0, 180), body: body?.slice(0, 500) ?? null })) });
    return { summary: `Notification "${title}" sent to ${users.length} account(s)${role ? ` with role ${role}` : ""}.` };
  },

  async setting_update(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const key = str(args, "key");
    const value = str(args, "value");
    if (!key || value === undefined) throw new Error("key and value are required");
    const allowed = ["siteName", "tagline", "contactEmail", "contactPhone", "officeAddress", "footerNote", "currency", "dataDisclaimer"];
    if (!allowed.includes(key)) throw new Error(`Setting "${key}" is not editable by the AI. Editable: ${allowed.join(", ")}.`);
    const existing = await db.setting.findUnique({ where: { key } });
    if (existing) await db.setting.update({ where: { key }, data: { value } });
    else await db.setting.create({ data: { key, value, group: "general", label: key } });
    return { summary: `Setting "${key}" updated to "${value.slice(0, 60)}".`, link: "/admin/settings" };
  },

  async copilot_config_update(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const key = str(args, "key");
    if (!key) throw new Error("copilot key is required");
    const agent = await resolveCopilot(key);
    if (!agent) throw new Error(`Copilot "${key}" not found`);
    const costLimitUsd = num(args, "costLimitUsd");
    if (costLimitUsd !== undefined && (costLimitUsd < 0 || costLimitUsd > 1000)) throw new Error("costLimitUsd must be between 0 and 1000");
    await db.aiAgent.update({
      where: { key: agent.key },
      data: {
        ...(str(args, "instructions") ? { instructions: str(args, "instructions") } : {}),
        ...(str(args, "model") ? { model: str(args, "model") } : {}),
        ...(costLimitUsd !== undefined ? { costLimitUsd } : {}),
      },
    });
    return { summary: `Copilot "${agent.name}" configuration updated.`, link: "/admin/copilots" };
  },

  async workflow_config_update(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const id = str(args, "id");
    if (!id) throw new Error("workflow id is required");
    const wf = await resolveWorkflow(id);
    if (!wf) throw new Error("Workflow not found");
    const status = str(args, "status");
    if (status && !["ACTIVE", "PAUSED"].includes(status)) throw new Error("status must be ACTIVE or PAUSED");
    const interval = num(args, "intervalMinutes");
    await db.workflow.update({
      where: { id: wf.id },
      data: {
        ...(status ? { status } : {}),
        ...(str(args, "trigger") === "MANUAL" || str(args, "trigger") === "SCHEDULE" ? { trigger: str(args, "trigger") } : {}),
        ...(interval !== undefined && interval >= 1 && interval <= 10080 ? { intervalMinutes: Math.round(interval), nextRunAt: str(args, "trigger") === "SCHEDULE" || wf.trigger === "SCHEDULE" ? new Date(Date.now() + interval * 60000) : wf.nextRunAt } : {}),
        ...(args.requireApproval === true || args.requireApproval === false ? { requireApproval: args.requireApproval as boolean } : {}),
      },
    });
    return { summary: `Workflow "${wf.name}" updated.`, link: "/admin/workflows" };
  },

  async automation_toggle(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const kind = str(args, "type");
    const paused = args.paused === true;
    if (kind === "copilot") {
      const key = str(args, "key");
      if (!key) throw new Error("copilot key is required");
      const agent = await resolveCopilot(key);
      if (!agent) throw new Error(`Copilot "${key}" not found`);
      await db.aiAgent.update({ where: { key: agent.key }, data: { status: paused ? "PAUSED" : "IDLE" } });
      return { summary: `Copilot "${agent.name}" ${paused ? "paused" : "resumed"}.`, link: "/admin/copilots" };
    }
    if (kind === "workflow") {
      const id = str(args, "id");
      if (!id) throw new Error("workflow id is required");
      const wf = await resolveWorkflow(id);
      if (!wf) throw new Error("Workflow not found");
      await db.workflow.update({ where: { id: wf.id }, data: { status: paused ? "PAUSED" : "ACTIVE" } });
      return { summary: `Workflow "${wf.name}" ${paused ? "paused" : "activated"}.`, link: "/admin/workflows" };
    }
    throw new Error('type must be "copilot" or "workflow"');
  },

  async agent_run(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const key = str(args, "key");
    if (!key) throw new Error("copilot key is required");
    const agent = await resolveCopilot(key);
    if (!agent) throw new Error(`Copilot "${key}" not found`);
    const logs: { ts: string; agentKey: string; level: string; message: string }[] = [];
    const items = await runAgent(agent.key, {}, logs);
    await db.systemLog.create({ data: { level: "AUDIT", source: "ai_chat", action: "agent_run", message: `Copilot "${key}" triggered via AI assistant by ${ctx.userName} — ${items} item(s)` } });
    return { summary: `Copilot "${key}" finished: ${items} item(s) produced. Output is in the Approval Center; full trace in System Logs.`, link: "/admin/copilots" };
  },

  async workflow_run(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const id = str(args, "id");
    if (!id) throw new Error("workflow id is required");
    const run = await runWorkflow(id, "MANUAL");
    return { summary: `Workflow run ${run.status}: ${run.summary}.`, data: { kind: "summary", item: run }, link: "/admin/workflows" };
  },

  async approval_decide(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const approvalId = str(args, "approvalId");
    const action = str(args, "action")?.toUpperCase();
    if (!approvalId || (action !== "APPROVE" && action !== "REJECT")) throw new Error("approvalId and action (APPROVE|REJECT) are required");
    const result = await resolveApproval({ approvalId, action, notes: str(args, "notes"), resolver: ctx.userName });
    return { summary: result.summary, link: "/admin/approvals" };
  },

  async source_write(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const name = str(args, "name");
    const url = str(args, "url");
    if (!name || !url || !url.startsWith("https://")) throw new Error("name and an https:// url are required");
    const type = str(args, "type");
    const method = str(args, "method");
    const accessLevel = str(args, "accessLevel");
    const existing = await db.researchSource.findUnique({ where: { name } });
    if (existing) {
      await db.researchSource.update({
        where: { name },
        data: { url, ...(type ? { type } : {}), ...(method ? { method } : {}), ...(accessLevel ? { accessLevel } : {}), ...(str(args, "notes") ? { notes: str(args, "notes") } : {}) },
      });
      return { summary: `Research source "${name}" updated.`, link: "/admin/sources" };
    }
    await db.researchSource.create({
      data: {
        name, url,
        type: ["GOVERNMENT", "PORTAL", "BANK", "NEWS"].includes(type ?? "") ? type! : "NEWS",
        method: ["RSS", "API", "CRAWL", "MANUAL"].includes(method ?? "") ? method! : "RSS",
        accessLevel: ["PUBLIC", "LICENSED", "RESTRICTED"].includes(accessLevel ?? "") ? accessLevel! : "PUBLIC",
        notes: str(args, "notes"),
      },
    });
    return { summary: `Research source "${name}" created.`, link: "/admin/sources" };
  },

  async source_check(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const name = str(args, "name");
    if (!name) throw new Error("source name is required");
    const result = await runOneSourceCheck(name);
    return { summary: `Source "${name}" is ${result.reachable ? "reachable" : "unreachable"} (status ${result.status}).`, link: "/admin/sources" };
  },
};

function safeParseArr(raw: string | null): { price: number; date: string }[] {
  try {
    const arr = JSON.parse(raw ?? "[]") as { price: number; date: string }[];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export async function executeTool(name: string, args: ToolArgs, ctx: ToolContext): Promise<ToolResult> {
  const fn = EXECUTORS[name];
  if (!fn) throw new Error(`Tool "${name}" has no executor — it is a human-only action`);
  return fn(args, ctx);
}
