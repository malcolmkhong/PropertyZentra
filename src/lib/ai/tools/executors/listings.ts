/** Area and project tools — reads (areas_list, area_get, project_search) and writes through services/areas.ts and services/projects.ts (preflight-aware). */
import { db } from "@/lib/core/db";
import type { Prisma } from "@prisma/client";
import { ALLOWED_PROJECT_STATUS, ALLOWED_PROJECT_TYPES, CHOICE_SYNONYMS } from "@/lib/property/server/listing-fields";
import { parseChoice } from "@/lib/services/service-utils";
import { AREA_FIELDS, checkAreaInput, checkAreaUpdate, createArea, updateArea } from "@/lib/services/areas";
import { PROJECT_DETAIL_FIELDS, PROJECT_MODERATION_FIELDS, checkProjectInput, checkProjectModeration, checkProjectUpdate, createProject, moderateProject, updateProjectDetails, type ProjectActor } from "@/lib/services/projects";
import { formatRM, parseList } from "@/lib/core/format";
import { argText, codeLabel, resolveArea, resolveProject, areaArg, countText, limitArg, rejectUnknownArgs, preflightPassed } from "./shared";
import type { ExecutorMap, ToolArgs, ToolContext } from "./types";

const projectType = (v: unknown) => parseChoice(v, ALLOWED_PROJECT_TYPES, "project type", CHOICE_SYNONYMS.propertyType);

const PROJECT_MODERATION: Record<string, { status?: string; verified?: boolean }> = {
  publish: { status: "ACTIVE" },
  unpublish: { status: "INACTIVE" },
  pending: { status: "PENDING" },
  verify: { verified: true },
  unverify: { verified: false },
};

/** areas_list `areas`: a list or a comma-separated text of area names / slugs, lower-cased; undefined = every area. */
function areaNames(value: unknown): string[] | undefined {
  const list = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  const names = list.filter((item): item is string => typeof item === "string").map((item) => item.trim().toLowerCase()).filter(Boolean);
  return names.length > 0 ? names.slice(0, 20) : undefined;
}

/** The amenity lists of an Area row (JSON [{type?, name, distanceKm}]), in the order the area page shows them. */
type AreaPlace = { type?: string; name: string; distanceKm?: number };
const AREA_PLACES = [
  { key: "transit", label: "Transit" },
  { key: "education", label: "Schools" },
  { key: "shopping", label: "Shopping" },
  { key: "healthcare", label: "Healthcare" },
  { key: "groceries", label: "Groceries" },
  { key: "parks", label: "Parks" },
] as const;

const actorOf = (ctx: ToolContext): ProjectActor => ({ id: ctx.userId, name: ctx.userName, via: "ai_chat" });

/** area (id, slug or exact name) → areaId, as the admin form sends it. */
async function withAreaId(args: ToolArgs): Promise<ToolArgs> {
  const { area: _area, ...rest } = args;
  const areaId = await areaArg(args);
  return areaId === undefined ? rest : { ...rest, areaId };
}

async function projectFor(args: ToolArgs) {
  const ref = argText(args, "id") ?? argText(args, "slug");
  if (!ref) throw new Error("id (project id, slug or exact name) is required");
  const project = await resolveProject(ref);
  if (!project) throw new Error(`Project "${ref}" not found`);
  return project;
}
export const listingsExecutors: ExecutorMap = {
  async areas_list(args) {
    rejectUnknownArgs(args, ["state", "sort", "limit", "areas"]);
    const state = argText(args, "state");
    const sort = parseChoice(args.sort, ["LISTINGS", "NAME", "MEDIAN_PRICE", "MEDIAN_PSF", "YIELD"], "sort", { MOST_LISTINGS: "LISTINGS", ACTIVE_LISTINGS: "LISTINGS", PRICE: "MEDIAN_PRICE", PSF: "MEDIAN_PSF", RENTAL_YIELD: "YIELD" }) ?? "LISTINGS";
    // only the areas the user named (names or slugs, case-insensitive): "compare KLCC and Mont Kiara"
    const picked = areaNames(args.areas);
    const all = await db.area.findMany({
      where: state ? { state: { contains: state } } : undefined,
      select: { id: true, slug: true, name: true, state: true, city: true, medianPrice: true, medianPsf: true, rentalYield: true, yoyGrowth: true, volume12m: true, latitude: true, longitude: true, _count: { select: { properties: { where: { status: "ACTIVE" } } } } },
    });
    const areas = picked ? all.filter((a) => picked.includes(a.name.toLowerCase()) || picked.includes(a.slug.toLowerCase())) : all;
    const missing = picked?.filter((ref) => !all.some((a) => a.name.toLowerCase() === ref || a.slug.toLowerCase() === ref)) ?? [];
    const by: Record<string, (a: (typeof areas)[number], b: (typeof areas)[number]) => number> = {
      LISTINGS: (a, b) => b._count.properties - a._count.properties || a.name.localeCompare(b.name),
      NAME: (a, b) => a.name.localeCompare(b.name),
      MEDIAN_PRICE: (a, b) => (b.medianPrice ?? -1) - (a.medianPrice ?? -1),
      MEDIAN_PSF: (a, b) => (b.medianPsf ?? -1) - (a.medianPsf ?? -1),
      YIELD: (a, b) => (b.rentalYield ?? -1) - (a.rentalYield ?? -1),
    };
    areas.sort(by[sort]);
    const shown = areas.slice(0, limitArg(args, 30, 60));
    const label: Record<string, string> = { LISTINGS: "active listings, most first", NAME: "name", MEDIAN_PRICE: "median price, highest first", MEDIAN_PSF: "median psf, highest first", YIELD: "rental yield, highest first" };
    return {
      summary: (missing.length ? `Not a coverage area: ${missing.join(", ")}.\n` : "") + (shown.length
        ? `Coverage areas${state ? ` in ${state}` : ""}, sorted by ${label[sort]}: ${countText(shown.length, areas.length, "area(s)")}.\n${shown.map((a, i) => `${i + 1}. ${a.name} (${a.city}, ${a.state}) — ${a._count.properties} active listing(s), median ${formatRM(a.medianPrice)}, ${a.medianPsf ? `RM ${Math.round(a.medianPsf)} psf` : "psf —"}${a.rentalYield ? `, yield ${a.rentalYield}%` : ""} · id ${a.id} · slug ${a.slug} · /areas/${a.slug}`).join("\n")}`
        : "No areas recorded."),
      table: { columns: ["Area", "State", "Active listings"], rows: shown.map((a) => [a.name, a.state, a._count.properties]) },
      // raw rows for the UI (area-compare, maps), in table order; the model reads the summary
      data: {
        kind: "areas",
        sort,
        state: state ?? null,
        total: areas.length,
        rows: shown.map((a) => ({
          id: a.id, slug: a.slug, name: a.name, state: a.state, city: a.city, activeListings: a._count.properties,
          medianPrice: a.medianPrice, medianPsf: a.medianPsf, rentalYield: a.rentalYield, yoyGrowth: a.yoyGrowth, volume12m: a.volume12m, latitude: a.latitude, longitude: a.longitude,
        })),
      },
      link: "/areas",
    };
  },

  async area_get(args) {
    rejectUnknownArgs(args, ["area", "id", "slug", "name"]);
    const ref = argText(args, "area") ?? argText(args, "id") ?? argText(args, "slug") ?? argText(args, "name");
    if (!ref) throw new Error("area (area id, slug or name) is required");
    const found = await resolveArea(ref);
    if (!found) throw new Error(`"${ref}" is not a coverage area — list them with "List areas"`);
    const activeListings = await db.property.count({ where: { areaId: found.id, status: "ACTIVE" } });
    const places = AREA_PLACES.flatMap(({ key, label }) => parseList<AreaPlace>(found[key]).filter((p) => p && typeof p.name === "string").map((p) => ({ label, ...p })));
    const placeText = (p: AreaPlace) => `${p.type ? `${p.type} ` : ""}${p.name}${typeof p.distanceKm === "number" ? ` (${p.distanceKm} km)` : ""}`;
    const facts = [
      found.medianPrice ? `median price ${formatRM(found.medianPrice)}` : "", found.medianPsf ? `median RM ${Math.round(found.medianPsf)} psf` : "",
      found.avgRentPsf ? `rent about RM ${found.avgRentPsf} psf / month` : "", found.rentalYield ? `rental yield ${found.rentalYield}%` : "",
      found.yoyGrowth !== null ? `price growth ${found.yoyGrowth}% year on year` : "", found.volume12m ? `${found.volume12m} transactions in 12 months` : "",
    ].filter(Boolean);
    return {
      summary: [
        `${found.name} (${[found.district, found.city, found.state].filter(Boolean).join(", ")}${found.postcode ? ` ${found.postcode}` : ""}) · id ${found.id} · slug ${found.slug} · /areas/${found.slug}`,
        found.description,
        `Market: ${facts.join(", ") || "no figures recorded"}; ${activeListings} active listing(s).`,
        ...AREA_PLACES.map(({ label }) => {
          const list = places.filter((p) => p.label === label);
          return `${label}: ${list.length ? list.map(placeText).join("; ") : "none recorded"}.`;
        }),
        "Distances are straight-line from the area centre, as on the area page.",
      ].join("\n"),
      table: places.length ? { columns: ["Nearby", "Place", "Distance"], rows: places.map((p) => [p.label, `${p.type ? `${p.type} ` : ""}${p.name}`, typeof p.distanceKm === "number" ? `${p.distanceKm} km` : "—"]) } : undefined,
      link: `/areas/${found.slug}`,
    };
  },

  async project_search(args, ctx) {
    rejectUnknownArgs(args, ["query", "area", "status", "type", "sort", "limit"]);
    const query = argText(args, "query");
    const status = ctx.role === "ADMIN" ? parseChoice(args.status, ALLOWED_PROJECT_STATUS, "status") : "ACTIVE";
    if (ctx.role !== "ADMIN" && args.status !== undefined && String(args.status).toUpperCase() !== "ACTIVE") throw new Error("Only published (active) projects are public");
    const type = projectType(args.type);
    const areaRef = argText(args, "area");
    const where: Prisma.ProjectWhereInput = {
      ...(status ? { status } : {}),
      ...(type ? { type } : {}),
      ...(query ? { OR: [{ name: { contains: query } }, { developer: { contains: query } }] } : {}),
      ...(areaRef ? { area: { OR: [{ id: areaRef }, { slug: areaRef }, { name: { contains: areaRef } }] } } : {}),
    };
    const sort = parseChoice(args.sort, ["NEWEST", "PRICE_ASC", "PRICE_DESC", "NAME", "COMPLETION"], "sort", { CHEAPEST: "PRICE_ASC", MOST_EXPENSIVE: "PRICE_DESC", LATEST: "NEWEST", COMPLETION_YEAR: "COMPLETION" }) ?? "NEWEST";
    const orderBy: Record<string, Prisma.ProjectOrderByWithRelationInput> = { NEWEST: { createdAt: "desc" }, PRICE_ASC: { priceFrom: "asc" }, PRICE_DESC: { priceFrom: "desc" }, NAME: { name: "asc" }, COMPLETION: { completionYear: "desc" } };
    const [total, projects] = await Promise.all([
      db.project.count({ where }),
      db.project.findMany({
        where, orderBy: orderBy[sort], take: limitArg(args, 8, 20),
        select: { id: true, slug: true, name: true, developer: true, status: true, type: true, tenure: true, priceFrom: true, completionYear: true, area: { select: { name: true } } },
      }),
    ]);
    return {
      summary: projects.length
        ? `Projects${query ? ` matching "${query}"` : ""}, sorted by ${sort.toLowerCase().replace("_", " ")}: ${countText(projects.length, total, "project(s)")}.\n${projects.map((p, i) => `${i + 1}. ${p.name} by ${p.developer} — ${codeLabel(p.type)}, ${codeLabel(p.tenure)}, from ${formatRM(p.priceFrom)}, completion ${p.completionYear ?? "—"}, ${p.area?.name ?? "—"}${ctx.role === "ADMIN" ? `, status ${codeLabel(p.status)}` : ""} · id ${p.id} · slug ${p.slug} · /projects/${p.slug}`).join("\n")}`
        : "No matching projects.",
      data: { kind: "summary", item: projects },
      link: "/projects",
    };
  },
  // ---- Writes: projects (services/projects — same rules as /api/admin/projects(/[id])) ----
  async project_create(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    rejectUnknownArgs(args, [...PROJECT_DETAIL_FIELDS, ...PROJECT_MODERATION_FIELDS, "area"]);
    const body = await withAreaId(args);
    if (ctx.dryRun) {
      const values = await checkProjectInput(body);
      return preflightPassed({ target: { label: `New project "${values.name}" by ${values.developer}`, href: "/admin/projects" } });
    }
    const created = await createProject(body, actorOf(ctx));
    return {
      summary: `Project "${created.name}" by ${created.developer} created — status ${created.status}${created.verified ? ", verified" : ", not verified"}; id ${created.id}, slug ${created.slug}.`,
      data: { kind: "summary", item: { id: created.id, slug: created.slug, name: created.name, status: created.status } },
      link: "/admin/projects",
    };
  },

  async project_update(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    rejectUnknownArgs(args, ["id", "slug", ...PROJECT_DETAIL_FIELDS, ...PROJECT_MODERATION_FIELDS, "area"]);
    const project = await projectFor(args);
    const { id: _id, slug: _slug, ...fields } = args;
    const body = await withAreaId(fields);
    if (ctx.dryRun) {
      await checkProjectUpdate(project.id, body);
      return preflightPassed({ target: { label: project.name, href: `/projects/${project.slug}` }, before: project });
    }
    const { item, fields: changed } = await updateProjectDetails(project.id, body, actorOf(ctx));
    return {
      summary: `Project "${item.name}" (id ${item.id}, slug ${item.slug}) updated: ${changed.join(", ")}.`,
      data: { kind: "summary", item: { id: item.id, slug: item.slug, name: item.name, updated: changed } },
      link: "/admin/projects",
    };
  },

  async project_publish(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    rejectUnknownArgs(args, ["id", "slug", "action"]);
    const action = argText(args, "action")?.toLowerCase();
    const move = action ? PROJECT_MODERATION[action] : undefined;
    if (!move) throw new Error(`action must be one of: ${Object.keys(PROJECT_MODERATION).join(", ")}`);
    const project = await projectFor(args);
    if (ctx.dryRun) {
      await checkProjectModeration(project.id, move);
      return preflightPassed({ target: { label: project.name, href: `/projects/${project.slug}` }, before: { status: project.status, verified: project.verified } });
    }
    const { item, previous } = await moderateProject(project.id, move, actorOf(ctx));
    return {
      summary: `Project "${item.name}" (id ${item.id}) — status ${previous.status} → ${item.status}, verified ${previous.verified ? "yes" : "no"} → ${item.verified ? "yes" : "no"}.`,
      data: { kind: "summary", item: { id: item.id, slug: item.slug, name: item.name, status: item.status, verified: item.verified } },
      link: "/admin/projects",
    };
  },

  // ---- Writes: areas (services/areas — same rules as /api/admin/areas(/[id])) ----
  async area_create(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    rejectUnknownArgs(args, AREA_FIELDS);
    if (ctx.dryRun) {
      const values = await checkAreaInput(args);
      return preflightPassed({ target: { label: `New area "${values.name}" (${values.state})`, href: "/admin/areas" } });
    }
    const created = await createArea(args, actorOf(ctx));
    return {
      summary: `Area "${created.name}" (${created.city}, ${created.state}) created — id ${created.id}, slug ${created.slug}.`,
      data: { kind: "summary", item: { id: created.id, slug: created.slug, name: created.name } },
      link: "/admin/areas",
    };
  },

  async area_update(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    rejectUnknownArgs(args, ["id", ...AREA_FIELDS]);
    const ref = argText(args, "id");
    if (!ref) throw new Error("id (area id, slug or exact name) is required");
    const area = await resolveArea(ref);
    if (!area) throw new Error(`Area "${ref}" not found`);
    const { id: _id, ...body } = args; // "slug" here is the NEW slug, like the admin form
    if (ctx.dryRun) {
      await checkAreaUpdate(area.id, body);
      return preflightPassed({ target: { label: area.name, href: `/areas/${area.slug}` }, before: area });
    }
    const { item, fields } = await updateArea(area.id, body, actorOf(ctx));
    return {
      summary: `Area "${item.name}" (id ${item.id}, slug ${item.slug}) updated: ${fields.join(", ")}.`,
      data: { kind: "summary", item: { id: item.id, slug: item.slug, name: item.name, updated: fields } },
      link: "/admin/areas",
    };
  },
};