/**
 * [INPUT]: depends on Prisma Client, @prisma/adapter-pg, DATABASE_URL, the deterministic RNG, image asset map and date helpers
 * [OUTPUT]: exports the shared Prisma client db plus deterministic RNG, image lookups and date offsets for seed modules
 * [POS]: foundation of prisma/seed/*; connects through the Postgres driver adapter required by the client-engine Prisma schema
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import images from "../../docs/images/image-assets.json";
import { malaysiaIsoDate } from "../../src/lib/core/format";

const connectionString = (process.env.DATABASE_URL ?? "").trim();
if (!connectionString) throw new Error("DATABASE_URL is required to seed the database");

export const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

// deterministic RNG so repeated seeds stay stable
function mulberry32(a: number) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const rand = mulberry32(20251128);
export const between = (min: number, max: number) => min + rand() * (max - min);
export const round = (n: number, step = 1) => Math.round(n / step) * step;

export const IMG = (k: string, i = 0) => {
  const arr = (images as Record<string, string[]>)[k as string];
  return arr && arr.length ? arr[i % arr.length] : null;
};
export const imgList = (keys: string[], seedIdx: number, n = 4) => {
  const out: string[] = [];
  keys.forEach((k) => {
    const arr = (images as Record<string, string[]>)[k as string] || [];
    if (arr.length) out.push(arr[seedIdx % arr.length]);
  });
  // fill up to n
  const all = ["condo_ext", "condo_int", "bedroom", "facilities", "terrace", "semid", "bungalow"]
    .map((k) => (images as Record<string, string[]>)[k]).flat().filter(Boolean);
  let i = seedIdx;
  while (out.length < n && all.length) { out.push(all[i % all.length]); i += 3; }
  return JSON.stringify(out.slice(0, n));
};

export const monthsAgo = (m: number, day = 15) => {
  const d = new Date(); d.setUTCDate(day); d.setUTCMonth(d.getUTCMonth() - m); return d;
};
export const daysAgo = (d: number) => new Date(Date.now() - d * 86400000);
export const daysAhead = (d: number) => new Date(Date.now() + d * 86400000);
// days offset with a specific hour of day in Malaysia time (any server zone), for viewing slots
export const daysFromNow = (d: number, hour: number) => {
  const day = malaysiaIsoDate(new Date(Date.now() + d * 86400000));
  return new Date(`${day}T${String(hour).padStart(2, "0")}:00:00+08:00`);
};
