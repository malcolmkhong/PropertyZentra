/**
 * RumahIQ seed script — realistic Malaysian subsale property content.
 * Run: bun prisma/seed.ts
 *
 * NOTE ON DATA HONESTY: transactions / market statistics seeded here are
 * SAMPLE records (isSample / verified flags) derived from public market
 * report figures. The UI labels them as samples. Connect real NAPIC/JPPH
 * data via Admin -> Research Sources for live data.
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import images from "../docs/images/image-assets.json";

const db = new PrismaClient();

// deterministic RNG so repeated seeds stay stable
function mulberry32(a: number) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20251128);
const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
const between = (min: number, max: number) => min + rand() * (max - min);
const round = (n: number, step = 1) => Math.round(n / step) * step;

const IMG = (k: string, i = 0) => {
  const arr = (images as Record<string, string[]>)[k as string];
  return arr && arr.length ? arr[i % arr.length] : null;
};
const imgList = (keys: string[], seedIdx: number, n = 4) => {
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

const monthsAgo = (m: number, day = 15) => {
  const d = new Date(); d.setUTCDate(day); d.setUTCMonth(d.getUTCMonth() - m); return d;
};
const daysAgo = (d: number) => new Date(Date.now() - d * 86400000);
const daysAhead = (d: number) => new Date(Date.now() + d * 86400000);
// days offset with a specific hour of day (local server time), for viewing slots
const daysFromNow = (d: number, hour: number) => {
  const dt = new Date(Date.now() + d * 86400000);
  dt.setHours(hour, 0, 0, 0);
  return dt;
};

async function main() {
  console.log("Seeding RumahIQ ...");
  // wipe (order matters for FKs)
  await db.$transaction([
    db.workflowRun.deleteMany(), db.workflow.deleteMany(), db.approval.deleteMany(),
    db.systemLog.deleteMany(), db.setting.deleteMany(), db.articleVersion.deleteMany(),
    db.blogPost.deleteMany(), db.newsArticle.deleteMany(), db.priceAlert.deleteMany(),
    db.savedSearch.deleteMany(), db.savedArea.deleteMany(), db.savedProperty.deleteMany(),
    db.notification.deleteMany(), db.appointment.deleteMany(), db.inquiryMessage.deleteMany(),
    db.inquiry.deleteMany(), db.lead.deleteMany(), db.loanProduct.deleteMany(), db.bank.deleteMany(),
    db.aiAgent.deleteMany(), db.researchSource.deleteMany(), db.rateRecord.deleteMany(),
    db.marketStatistic.deleteMany(), db.transaction.deleteMany(),
    db.property.deleteMany(), db.project.deleteMany(), db.area.deleteMany(),
    db.user.deleteMany(),
  ]);

  // ================= USERS =================
  const hash = (p: string) => bcrypt.hashSync(p, 10);
  const admin = await db.user.create({
    data: { email: "admin@rumahiq.my", password: hash("Admin123!"), name: "Aisyah Rahman", role: "ADMIN", phone: "+603-2711 8888", bio: "Platform administrator", avatar: IMG("team", 0) },
  });
  const agents = await Promise.all([
    { email: "sarah.lim@rumahiq.my", name: "Sarah Lim", phone: "+6012-335 8821", agency: "Heartland Realty Sdn Bhd", license: "REN 23841", bio: "Klang Valley condominium specialist with 9 years of subsale experience.", avatar: IMG("team", 1), agentStatus: "APPROVED", agentReviewedAt: new Date() },
    { email: "farid.aziz@rumahiq.my", name: "Farid Aziz", phone: "+6019-772 4103", agency: "Nusa Property Partners", license: "REA 1187", bio: "Landed homes in PJ, Damansara and Shah Alam. Negotiation-first approach.", avatar: IMG("team", 2), agentStatus: "APPROVED", agentReviewedAt: new Date() },
    { email: "wei.jin@rumahiq.my", name: "Tan Wei Jin", phone: "+6013-448 9065", agency: "Metro Home Consultancy", license: "REN 31792", bio: "Focus on KLCC and Mont Kiara high-rise subsales and rentals.", avatar: IMG("team", 0), agentStatus: "APPROVED", agentReviewedAt: new Date() },
  ].map((a) => db.user.create({ data: { ...a, password: hash("Agent123!"), role: "AGENT" } })));
  const demoUser = await db.user.create({
    data: { email: "user@rumahiq.my", password: hash("User123!"), name: "Nurul Huda", role: "USER", phone: "+6017-601 2250", newsletter: true },
  });
  // pending agent application — exercises the admin verification queue
  await db.user.create({
    data: {
      email: "hafiz.rahman@propnasional.my", password: hash("Agent123!"), name: "Hafiz Rahman", role: "USER",
      phone: "+6011-2334 9980", agency: "Propnasional Realty", license: "REN 45110",
      bio: "New agent covering Kajang and Bangi landed homes.",
      agentStatus: "PENDING", agentAppliedAt: daysAgo(1),
    },
  });

  // ================= AGENT LEADS =================
  // Standalone contact pipeline for the demo agent (Sarah Lim).
  const leads: [string, string | null, string | null, string, string, string, string, number][] = [
    ["Ahmad Zulkifli", "ahmad.zulkifli@gmail.com", "+6012-649 3371", "REFERRAL", "NEW", "3-bedroom condo in Mont Kiara, budget around RM 700k", "Referred by a past client. Call back Thursday evening.", 0.2],
    ["Priya Darshini", "priya.d@outlook.com", "+6019-220 8456", "WALK_IN", "CONTACTED", "First-time buyer, looking at Cheras serviced residences under RM 450k", "Visited booth at Sunway Velocity fair. Sent 4 listing links via WhatsApp.", 1.5],
    ["Kevin Wong", "kevin.wong@propertyfund.my", "+6013-771 2290", "PORTAL", "QUALIFIED", "KLCC 2-bed for investment, rental yield above 4% preferred", "Pre-approved loan. Wants to view The Horizon Bangsar South this weekend.", 3],
    ["Siti Noor Aisyah", null, "+6011-905 6634", "REFERRAL", "CONVERTED", "Petaling Jaya terrace for own stay, RM 600-650k", "Deal closed — introduced to Farid Aziz for the PJ Sector 7 listing.", 9],
    ["Rajesh Kumar", "rajesh.k@example.com", null, "PORTAL", "LOST", "Ampang freehold condo below RM 380k", "Budget did not match available stock; will revisit next year.", 12],
  ];
  for (const [name, email, phone, source, status, interest, notes, agoDays] of leads) {
    await db.lead.create({
      data: {
        agentId: agents[0].id, name, email, phone, source, status, interest, notes,
        createdAt: daysAgo(agoDays + 2), updatedAt: daysAgo(agoDays),
      },
    });
  }

  // ================= AREAS =================
  type AreaSeed = {
    slug: string; name: string; state: string; city: string; district: string; postcode: string;
    lat: number; lng: number; medianPsf: number; rentPsf: number; yoy: number; vol: number; img: string;
    desc: string;
    transit: { type: string; name: string; distanceKm: number }[];
    education: { name: string; distanceKm: number }[];
    shopping: { name: string; distanceKm: number }[];
    healthcare: { name: string; distanceKm: number }[];
    groceries: { name: string; distanceKm: number }[];
    parks: { name: string; distanceKm: number }[];
  };
  const areas: AreaSeed[] = [
    { slug: "klcc", name: "KLCC", state: "Kuala Lumpur", city: "Kuala Lumpur", district: "City Centre", postcode: "50088", lat: 3.1578, lng: 101.7118, medianPsf: 1120, rentPsf: 3.9, yoy: 2.4, vol: 312, img: IMG("klcc", 0)!, desc: "Kuala Lumpur's golden triangle centred on the Petronas Twin Towers and KLCC Park. The country's most prestigious high-rise address with five-star amenities, the KLCC LRT hub and the 50-acre KLCC Park at its heart.", transit: [{ type: "LRT", name: "KLCC Station (Kelana Jaya Line)", distanceKm: 0.2 }, { type: "MRT", name: "Conlay Station (SBK Line)", distanceKm: 0.9 }, { type: "Bus", name: "Go KL City Bus (free)", distanceKm: 0.3 }], education: [{ name: "SK (P) Jalan Batu", distanceKm: 1.1 }, { name: "Fairview International School", distanceKm: 1.8 }, { name: "Methodist Boys School KL", distanceKm: 2.4 }], shopping: [{ name: "Suria KLCC", distanceKm: 0.1 }, { name: "Avenue K", distanceKm: 0.5 }, { name: "Pavilion Kuala Lumpur", distanceKm: 1.6 }], healthcare: [{ name: "Gleneagles KL", distanceKm: 1.2 }, { name: "Hospital Kuala Lumpur", distanceKm: 2.9 }], groceries: [{ name: "Four Seasons Place Supermarket", distanceKm: 0.6 }, { name: "Village Grocer Suria KLCC", distanceKm: 0.1 }], parks: [{ name: "KLCC Park", distanceKm: 0.1 }, { name: "Titiwangsa Lake Gardens", distanceKm: 2.2 }] },
    { slug: "mont-kiara", name: "Mont Kiara", state: "Kuala Lumpur", city: "Kuala Lumpur", district: "Segambut", postcode: "50480", lat: 3.1706, lng: 101.6490, medianPsf: 780, rentPsf: 2.9, yoy: 1.8, vol: 465, img: IMG("montkiara", 0)!, desc: "Established expat-favourite enclave known for family-friendly condominiums, international schools and mature amenities. Strong rental demand from expatriate and corporate tenants.", transit: [{ type: "MRT", name: "MRT feeder to Spring Uptown (SBK Line)", distanceKm: 1.2 }, { type: "Bus", name: "Rapid KL T818 feeder", distanceKm: 0.3 }], education: [{ name: "Garden International School", distanceKm: 1.0 }, { name: "Mont Kiara International School", distanceKm: 1.5 }, { name: "SRI Bestari (private)", distanceKm: 2.1 }], shopping: [{ name: "1 Mont' Kiara", distanceKm: 0.4 }, { name: "Solaris Mont Kiara", distanceKm: 0.7 }, { name: "Publika Shopping Gallery", distanceKm: 1.6 }], healthcare: [{ name: "KPJ Damansara Specialist", distanceKm: 3.4 }, { name: "Clinic Kiara Medical", distanceKm: 0.5 }], groceries: [{ name: "Village Grocer 1 Mont Kiara", distanceKm: 0.4 }, { name: "Jaya Grocer Solaris", distanceKm: 0.7 }], parks: [{ name: "Bukit Kiara Federal Park", distanceKm: 2.0 }, { name: "Desa ParkCity Waterfront", distanceKm: 2.6 }] },
    { slug: "bangsar", name: "Bangsar", state: "Kuala Lumpur", city: "Kuala Lumpur", district: "Lembah Pantai", postcode: "59000", lat: 3.1340, lng: 101.6680, medianPsf: 905, rentPsf: 3.4, yoy: 3.1, vol: 288, img: IMG("bangsar", 0)!, desc: "Premium hillside suburb popular with professionals, famed for Telawi's café and dining strip, established tree-lined streets and a mix of high-rise and landed housing.", transit: [{ type: "LRT", name: "Bangsar Station (Kelana Jaya Line)", distanceKm: 1.1 }, { type: "KTM", name: "Seputeh Station", distanceKm: 1.9 }], education: [{ name: "SK Bangsar", distanceKm: 0.6 }, { name: "Sri Dasmesh International School", distanceKm: 1.3 }], shopping: [{ name: "Bangsar Village I & II", distanceKm: 0.4 }, { name: "Mid Valley Megamall", distanceKm: 2.1 }], healthcare: [{ name: "Pantai Hospital KL", distanceKm: 1.4 }], groceries: [{ name: "Village Grocer Bangsar Village", distanceKm: 0.4 }, { name: "Mercato Mid Valley", distanceKm: 2.1 }], parks: [{ name: "Bukit Bandaraya Recreational Park", distanceKm: 0.8 }] },
    { slug: "damansara-heights", name: "Damansara Heights", state: "Kuala Lumpur", city: "Kuala Lumpur", district: "Bukit Damansara", postcode: "50490", lat: 3.1518, lng: 101.6520, medianPsf: 1050, rentPsf: 3.6, yoy: 2.7, vol: 132, img: IMG("bangsar", 1)!, desc: "One of Kuala Lumpur's most established upscale enclaves — leafy cul-de-sacs, embassies, and low-density luxury residences minutes from Damansara City and Bangsar.", transit: [{ type: "MRT", name: "Pusat Bandar Damansara (SBK Line)", distanceKm: 0.9 }, { type: "MRT", name: "Semantan Station", distanceKm: 1.4 }], education: [{ name: "SK Bukit Damansara", distanceKm: 0.7 }, { name: "Sri Cempaka (private)", distanceKm: 1.0 }], shopping: [{ name: "Damansara City Mall", distanceKm: 1.0 }, { name: "Bangsar Village", distanceKm: 1.8 }], healthcare: [{ name: "Pantai Hospital KL", distanceKm: 2.2 }], groceries: [{ name: "Jaya Grocer DC Mall", distanceKm: 1.0 }], parks: [{ name: "Bukit Damansara Forest Reserve", distanceKm: 0.9 }] },
    { slug: "petaling-jaya", name: "Petaling Jaya", state: "Selangor", city: "Petaling Jaya", district: "PJ Central", postcode: "46200", lat: 3.1300, lng: 101.6240, medianPsf: 625, rentPsf: 2.4, yoy: 2.2, vol: 512, img: IMG("pj", 0)!, desc: "Mature satellite city with Section 14's commercial hub, established schools and the Asia Jaya LRT link. Strong subsale depth across terraces, apartments and condos.", transit: [{ type: "LRT", name: "Asia Jaya Station (Kelana Jaya Line)", distanceKm: 0.8 }, { type: "BRT", name: "Sunway BRT Line", distanceKm: 2.4 }], education: [{ name: "SMK (P) Sri Aman", distanceKm: 0.9 }, { name: "La Salle PJ", distanceKm: 1.5 }], shopping: [{ name: "Amcorp Mall", distanceKm: 0.6 }, { name: "3 Damansara", distanceKm: 1.9 }, { name: "One Utama", distanceKm: 3.0 }], healthcare: [{ name: "Assunta Hospital", distanceKm: 1.2 }, { name: "Subang Jaya Medical Centre", distanceKm: 5.5 }], groceries: [{ name: "Village Grocer Jaya 33", distanceKm: 0.5 }], parks: [{ name: "Taman Jaya Park", distanceKm: 1.1 }] },
    { slug: "damansara-utama", name: "Damansara Utama", state: "Selangor", city: "Petaling Jaya", district: "Damansara Utama", postcode: "47100", lat: 3.1350, lng: 101.6150, medianPsf: 645, rentPsf: 2.6, yoy: 2.9, vol: 318, img: IMG("pj", 1)!, desc: "Uptown Damansara mixes office towers, cafés and established terrace housing with Uptown's night market culture, minutes from the Sprint Highway and One Utama.", transit: [{ type: "MRT", name: "Damansara Utama (SSP Line)", distanceKm: 0.3 }], education: [{ name: "SMK Damansara Utama", distanceKm: 0.5 }], shopping: [{ name: "One Utama Shopping Centre", distanceKm: 1.4 }, { name: "The Starling Mall", distanceKm: 1.0 }], healthcare: [{ name: "KPJ Damansara Specialist", distanceKm: 1.8 }], groceries: [{ name: "Jaya Grocer The Starling", distanceKm: 1.0 }], parks: [{ name: "Taman Wawasan Recreational Park", distanceKm: 1.6 }] },
    { slug: "subang-jaya", name: "Subang Jaya", state: "Selangor", city: "Subang Jaya", district: "SS 12-19", postcode: "47500", lat: 3.0780, lng: 101.5860, medianPsf: 480, rentPsf: 2.0, yoy: 1.9, vol: 437, img: IMG("subang", 0)!, desc: "Self-contained township centred on SS15's college belt with quick LRT access, mature schools, and one of the deepest subsale terraces markets in Klang Valley.", transit: [{ type: "LRT", name: "SS 15 Station (Kelana Jaya Line)", distanceKm: 0.4 }, { type: "KTM", name: "Subang Jaya Station", distanceKm: 1.3 }], education: [{ name: "SMK Subang Jaya", distanceKm: 0.6 }, { name: "Taylor's College Subang Jaya", distanceKm: 0.8 }], shopping: [{ name: "Main Place Mall", distanceKm: 0.9 }, { name: "Sunway Pyramid", distanceKm: 1.8 }], healthcare: [{ name: "Subang Jaya Medical Centre", distanceKm: 1.1 }], groceries: [{ name: "Mydin USJ", distanceKm: 1.7 }, { name: "The Store SS15", distanceKm: 0.5 }], parks: [{ name: "SS15 Field & Community Court", distanceKm: 0.4 }] },
    { slug: "shah-alam", name: "Shah Alam", state: "Selangor", city: "Shah Alam", district: "Section 2-13", postcode: "40000", lat: 3.0730, lng: 101.5180, medianPsf: 335, rentPsf: 1.4, yoy: 1.2, vol: 396, img: IMG("shahalam", 0)!, desc: "Selangor's state capital with government offices, i-City's tech precinct and value-for-money housing; popular with first-time buyers priced out of central Klang Valley.", transit: [{ type: "KTM", name: "Shah Alam Station", distanceKm: 1.1 }, { type: "LRT", name: "Glenmarie LRT extension via feeder", distanceKm: 2.0 }], education: [{ name: "SK Seksyen 7", distanceKm: 0.8 }, { name: "UiTM Shah Alam", distanceKm: 2.5 }], shopping: [{ name: "Setia City Mall", distanceKm: 4.5 }, { name: "Plaza Shah Alam", distanceKm: 0.9 }, { name: "Central i-City", distanceKm: 2.2 }], healthcare: [{ name: "Hospital Shah Alam", distanceKm: 1.4 }], groceries: [{ name: "Mydin Shah Alam", distanceKm: 1.0 }], parks: [{ name: "Shah Alam Lake Gardens", distanceKm: 0.8 }] },
    { slug: "cheras", name: "Cheras", state: "Kuala Lumpur", city: "Kuala Lumpur", district: "Cheras", postcode: "56100", lat: 3.1010, lng: 101.7250, medianPsf: 435, rentPsf: 1.8, yoy: 2.0, vol: 401, img: IMG("cheras", 0)!, desc: "Value corridor southeast of the city with MRT SBK stations at Taman Mutiara and Taman Connaught, Sunway Velocity's retail core and abundant subsale condos.", transit: [{ type: "MRT", name: "Taman Mutiara (SBK Line)", distanceKm: 0.5 }, { type: "MRT", name: "Taman Connaught", distanceKm: 1.2 }], education: [{ name: "SMK Cheras", distanceKm: 0.7 }], shopping: [{ name: "Sunway Velocity Mall", distanceKm: 1.3 }, { name: "Cheras Leisure Mall", distanceKm: 1.0 }], healthcare: [{ name: "Hospital Universiti Kebangsaan Malaysia (HUKM)", distanceKm: 1.8 }], groceries: [{ name: "Econsave Cheras", distanceKm: 0.9 }], parks: [{ name: "Taman Tasik Permaisuri", distanceKm: 1.6 }] },
    { slug: "ampang", name: "Ampang", state: "Kuala Lumpur", city: "Kuala Lumpur", district: "Ampang Hilir / Ampang Jaya", postcode: "55000", lat: 3.1490, lng: 101.7560, medianPsf: 455, rentPsf: 1.9, yoy: 1.5, vol: 264, img: IMG("ampang", 0)!, desc: "Established eastern suburb spanning KL and Ampang Jaya — embassies along Ampang Hilir, Korean community hubs and quick MRT SBK access from Maluri.", transit: [{ type: "LRT", name: "Maluri Station (SBK Line)", distanceKm: 1.0 }], education: [{ name: "SK Ampang", distanceKm: 0.8 }, { name: "Fairview International School", distanceKm: 2.2 }], shopping: [{ name: "Ampang Point", distanceKm: 0.7 }, { name: "AEON Maluri", distanceKm: 1.4 }], healthcare: [{ name: "Gleneagles KL", distanceKm: 2.6 }], groceries: [{ name: "Ampang Point Supermarket", distanceKm: 0.7 }], parks: [{ name: "Taman Rimba Ampang", distanceKm: 2.1 }] },
    { slug: "puchong", name: "Puchong", state: "Selangor", city: "Puchong", district: "Bandar Puteri / Kinrara", postcode: "47100", lat: 3.0190, lng: 101.6160, medianPsf: 425, rentPsf: 1.7, yoy: 1.7, vol: 388, img: IMG("puchong", 0)!, desc: "Growing southern corridor straddling the LDP with Bandar Puteri's dining belt, lake parks and the AEON mall; popular balance of price and connectivity.", transit: [{ type: "LRT", name: "IOI Mall Station (Sri Petaling Line)", distanceKm: 0.6 }, { type: "BRT", name: "Sunway BRT", distanceKm: 3.1 }], education: [{ name: "SK Puchong Perdana", distanceKm: 1.0 }], shopping: [{ name: "AEON Bandar Puteri", distanceKm: 0.5 }, { name: "IOI Mall Puchong", distanceKm: 0.7 }], healthcare: [{ name: "Columbia Asia Hospital Puchong", distanceKm: 1.2 }], groceries: [{ name: "Giant Bandar Puteri", distanceKm: 0.6 }], parks: [{ name: "Bandar Puteri Lake Park", distanceKm: 0.9 }] },
    { slug: "cyberjaya", name: "Cyberjaya", state: "Selangor", city: "Cyberjaya", district: "Cyber 1-9", postcode: "63000", lat: 2.9500, lng: 101.6560, medianPsf: 380, rentPsf: 1.6, yoy: -0.8, vol: 219, img: IMG("cyberjaya", 0)!, desc: "Malaysia's tech hub with campus-style offices, Shaftsbury and SkyPark developments, and yield-friendly entry pricing supported by tech-worker rental demand.", transit: [{ type: "Bus", name: "Rapid KL / feeder to KLIA Transit via Salak Tinggi", distanceKm: 3.0 }], education: [{ name: "Cyberjaya University College of Medical Sciences", distanceKm: 1.2 }, { name: "Multimedia University Cyberjaya", distanceKm: 1.8 }], shopping: [{ name: "DPULZE Shopping Centre", distanceKm: 0.5 }, { name: "Tamarind Square", distanceKm: 0.9 }], healthcare: [{ name: "Columbia Asia Cyberjaya", distanceKm: 0.8 }], groceries: [{ name: "Tamarind Square Grocer", distanceKm: 0.9 }], parks: [{ name: "Cyberjaya Lake Gardens", distanceKm: 1.1 }] },
    { slug: "kajang", name: "Kajang", state: "Selangor", city: "Kajang", district: "Kajang Town / Sungai Chua", postcode: "43000", lat: 2.9920, lng: 101.7900, medianPsf: 355, rentPsf: 1.4, yoy: 1.4, vol: 276, img: IMG("kajang", 0)!, desc: "MRCB-anchored Kajang 2 and metro-linked town centre deliver MRT SBK access at half the city's psf — strong pick for affordability-led buyers and landlords.", transit: [{ type: "MRT", name: "Kajang Station (SBK Line)", distanceKm: 0.4 }, { type: "KTM", name: "UKM Station (adjacent line)", distanceKm: 2.9 }], education: [{ name: "SK Jalan Kajang", distanceKm: 0.6 }, { name: "SMK Kajang Utama", distanceKm: 1.4 }], shopping: [{ name: "Metro Point Complex", distanceKm: 0.5 }, { name: "Grand Suria Mall Kajang", distanceKm: 2.1 }], healthcare: [{ name: "Hospital Kajang", distanceKm: 0.8 }], groceries: [{ name: "Giant Kajang", distanceKm: 0.9 }], parks: [{ name: "Taman Rekreasi Sungai Chua", distanceKm: 1.3 }] },
    { slug: "seri-kembangan", name: "Seri Kembangan", state: "Selangor", city: "Seri Kembangan", district: "Serdang", postcode: "43300", lat: 3.0120, lng: 101.7000, medianPsf: 430, rentPsf: 1.7, yoy: 2.1, vol: 232, img: IMG("puchong", 1)!, desc: "Southern growth pocket between Puchong and Kajang with The Mines, UPM university belt and MRT SBK access at Serdang Raya.", transit: [{ type: "MRT", name: "Serdang Raya Utara (SBK Line)", distanceKm: 1.1 }], education: [{ name: "Universiti Putra Malaysia", distanceKm: 1.9 }], shopping: [{ name: "The Mines Shopping Mall", distanceKm: 1.0 }, { name: "South City Plaza", distanceKm: 1.6 }], healthcare: [{ name: "Columbia Asia Seri Kembangan", distanceKm: 1.4 }], groceries: [{ name: "Mydin Seri Kembangan", distanceKm: 1.2 }], parks: [{ name: "Mines Wonderland Lake", distanceKm: 1.1 }] },
    { slug: "setapak", name: "Setapak", state: "Kuala Lumpur", city: "Kuala Lumpur", district: "Wangsa Maju / Taman Melati", postcode: "53300", lat: 3.1870, lng: 101.7250, medianPsf: 400, rentPsf: 1.6, yoy: 1.1, vol: 298, img: IMG("ampang", 1)!, desc: "Northern education belt around TAR UMT with LRT Kelana Jaya-line stations, value condos and steady student rental demand.", transit: [{ type: "LRT", name: "Wangsa Maju Station", distanceKm: 0.7 }, { type: "LRT", name: "Taman Melati Station", distanceKm: 1.2 }], education: [{ name: "TAR UMT Main Campus", distanceKm: 0.8 }, { name: "UIA Gombak", distanceKm: 3.5 }], shopping: [{ name: "Setapak Central Mall", distanceKm: 0.9 }, { name: "Wangsa Walk Mall", distanceKm: 1.3 }], healthcare: [{ name: "Klinik Kesihatan Danau Kota", distanceKm: 1.1 }], groceries: [{ name: "NSK Trade City Danau Kota", distanceKm: 1.0 }], parks: [{ name: "Taman Tasik Titiwangsa", distanceKm: 3.4 }] },
    { slug: "old-klang-road", name: "Old Klang Road", state: "Kuala Lumpur", city: "Kuala Lumpur", district: "Jalan Klang Lama corridor", postcode: "58000", lat: 3.1050, lng: 101.6790, medianPsf: 520, rentPsf: 2.1, yoy: 2.3, vol: 305, img: IMG("cheras", 1)!, desc: "Central-south corridor with Mid Valley and Bangsar South within reach; the Mid Valley City spillover keeps condo demand resilient along the Federal Highway.", transit: [{ type: "KTM", name: "KTM Pantai Dalam", distanceKm: 0.9 }, { type: "LRT", name: "Angkasapuri (KJL)", distanceKm: 1.4 }], education: [{ name: "SK Jalan Klang Lama", distanceKm: 0.6 }], shopping: [{ name: "Mid Valley Megamall", distanceKm: 2.2 }, { name: "Pearl Point Shopping Mall", distanceKm: 0.8 }], healthcare: [{ name: "IHEAL Medical Centre", distanceKm: 1.5 }], groceries: [{ name: "99 Speedmart / Lotus's Kuchai", distanceKm: 1.3 }], parks: [{ name: "Taman Desa Lakeside Park", distanceKm: 1.2 }] },
  ];

  const areaRows: Record<string, { id: string; medianPsf: number; rentPsf: number }> = {};
  for (const a of areas) {
    const row = await db.area.create({
      data: {
        slug: a.slug, name: a.name, state: a.state, city: a.city, district: a.district,
        postcode: a.postcode, latitude: a.lat, longitude: a.lng, image: a.img, description: a.desc,
        medianPsf: a.medianPsf, medianPrice: round(a.medianPsf * between(850, 1150), 1000),
        avgRentPsf: a.rentPsf, rentalYield: Math.round((a.rentPsf * 12 * 100 / a.medianPsf) * 10) / 10,
        yoyGrowth: a.yoy, volume12m: a.vol,
        transit: JSON.stringify(a.transit), education: JSON.stringify(a.education),
        shopping: JSON.stringify(a.shopping), healthcare: JSON.stringify(a.healthcare),
        groceries: JSON.stringify(a.groceries), parks: JSON.stringify(a.parks),
      },
    });
    areaRows[a.slug] = { id: row.id, medianPsf: a.medianPsf, rentPsf: a.rentPsf };
  }

  // ================= PROJECTS =================
  type ProjSeed = { slug: string; name: string; developer: string; type: string; tenure: string; area: string; year: number; units: number; floors: number; fee: number; psf: number; verified: boolean; desc: string; facilities: string[] };
  const FAC = {
    condo: ["Swimming Pool", "Wading Pool", "Gymnasium", "Sauna", "Tennis Court", "Squash Court", "Playground", "BBQ Area", "Multipurpose Hall", "Convenience Store", "24-Hour Security", "CCTV Surveillance", "Covered Parking", "Landscaped Garden", "Jogging Track", "Yoga Deck", "Co-Working Lounge"],
  };
  const projects: ProjSeed[] = [
    { slug: "setia-sky-residences", name: "Setia Sky Residences", developer: "S P Setia", type: "CONDOMINIUM", tenure: "FREEHOLD", area: "klcc", year: 2013, units: 568, floors: 42, fee: 0.58, psf: 1180, verified: true, desc: "Twin-tower luxury development by S P Setia directly overlooking KLCC Park, with sky bridges, the Sky Lounge and direct covered link to Suria KLCC.", facilities: FAC.condo.slice(0, 14) },
    { slug: "the-troika", name: "The Troika", developer: "Bukit Kiara Properties", type: "CONDOMINIUM", tenure: "FREEHOLD", area: "klcc", year: 2010, units: 230, floors: 38, fee: 0.72, psf: 1320, verified: true, desc: "Three curving towers of 38 residence floors on Jalan Binjai, renowned for oversized layouts, private lift lobbies and KLCC Park views.", facilities: FAC.condo.slice(0, 15) },
    { slug: "binjai-8", name: "Binjai 8", developer: "UOL Group / SingLand", type: "CONDOMINIUM", tenure: "FREEHOLD", area: "klcc", year: 2009, units: 272, floors: 35, fee: 0.52, psf: 1080, verified: false, desc: "Established KLCC residence on Jalan Binjai with resort pool deck and mature landscaping; popular with corporate tenants for its park-side location.", facilities: FAC.condo.slice(0, 12) },
    { slug: "vortex-klcc", name: "Vortex KLCC", developer: "Orchid Development Group", type: "SERVICED_RESIDENCE", tenure: "FREEHOLD", area: "klcc", year: 2017, units: 415, floors: 43, fee: 0.62, psf: 980, verified: false, desc: "Modern serviced residence tower with helipad crown, sky gym on level 43 and walkable access to KLCC LRT and Suria mall.", facilities: FAC.condo.slice(0, 13) },
    { slug: "10-mont-kiara", name: "10 Mont Kiara (10MK)", developer: "Asian Pac Holdings", type: "CONDOMINIUM", tenure: "FREEHOLD", area: "mont-kiara", year: 2010, units: 486, floors: 35, fee: 0.31, psf: 745, verified: true, desc: "Two 35-storey towers on Jalan Kiara with extensive resort facilities and one of Mont Kiara's most active subsale and rental markets.", facilities: FAC.condo.slice(0, 14) },
    { slug: "solaris-mont-kiara", name: "Solaris Mont Kiara", developer: "Sunrise Berhad", type: "CONDOMINIUM", tenure: "FREEHOLD", area: "mont-kiara", year: 2008, units: 296, floors: 26, fee: 0.28, psf: 700, verified: true, desc: "Sunrise-built towers above the Solaris dining precinct; efficient layouts and proven expat rental track record.", facilities: FAC.condo.slice(0, 13) },
    { slug: "kiaraville", name: "Kiaraville", developer: "Sunrise Berhad", type: "CONDOMINIUM", tenure: "FREEHOLD", area: "mont-kiara", year: 2011, units: 521, floors: 31, fee: 0.29, psf: 720, verified: false, desc: "Family-scale Mont Kiara development with large facilities deck, minutes from Garden International School and 1 Mont' Kiara.", facilities: FAC.condo.slice(0, 14) },
    { slug: "the-horizon-bangsar-south", name: "The Horizon, Bangsar South", developer: "UOA Group", type: "SERVICED_RESIDENCE", tenure: "LEASEHOLD (99 yrs)", area: "bangsar", year: 2013, units: 440, floors: 39, fee: 0.45, psf: 860, verified: true, desc: "UOA's flagship towers within the Bangsar South city-within-a-city, linked to the Nexus and The Vertical offices, with Kerinchi LRT and Bangsar Village nearby.", facilities: FAC.condo.slice(0, 15) },
    { slug: "nexis-bangsar-south", name: "Nexis, Bangsar South", developer: "UOA Group", type: "SERVICED_RESIDENCE", tenure: "LEASEHOLD (99 yrs)", area: "bangsar", year: 2016, units: 352, floors: 32, fee: 0.42, psf: 900, verified: false, desc: "Low-density enclave of SoFo suites and garden villas within Bangsar South's park precinct.", facilities: FAC.condo.slice(0, 12) },
    { slug: "damansara-city-residences", name: "Damansara City Residences (DC Residences)", developer: "GuocoLand Malaysia", type: "SERVICED_RESIDENCE", tenure: "FREEHOLD", area: "damansara-heights", year: 2018, units: 300, floors: 33, fee: 0.65, psf: 1240, verified: true, desc: "Integrated development above DC Mall on the Jalan Damanlela site; direct MRT Pusat Bandar Damansara link.", facilities: FAC.condo.slice(0, 15) },
    { slug: "the-waverly-tropicana", name: "The Waverly, Tropicana", developer: "Dijaya Corp", type: "CONDOMINIUM", tenure: "FREEHOLD", area: "petaling-jaya", year: 2016, units: 286, floors: 29, fee: 0.36, psf: 640, verified: false, desc: "Garden-facing towers in Tropicana Golf & Country Resort fringe with golf course views and double-volume balconies.", facilities: FAC.condo.slice(0, 13) },
    { slug: "casa-tropicana", name: "Casa Tropicana", developer: "Tropicana Corporation", type: "CONDOMINIUM", tenure: "FREEHOLD", area: "petaling-jaya", year: 2014, units: 636, floors: 28, fee: 0.26, psf: 560, verified: true, desc: "Six-block resort development with 2.9-acre facilities deck and direct link to Tropicana City Mall.", facilities: FAC.condo.slice(0, 14) },
    { slug: "kwasa-damansara-residences", name: "Kwasa Damansara Residences", developer: "Kwasa Land", type: "SERVICED_RESIDENCE", tenure: "LEASEHOLD (99 yrs)", area: "damansara-utama", year: 2019, units: 480, floors: 31, fee: 0.33, psf: 610, verified: false, desc: "Township residences beside the Kwasa Damansara MRT interchange and KDU campus belt.", facilities: FAC.condo.slice(0, 12) },
    { slug: "the-w-subang", name: "The W Subang", developer: "Sime Darby Property", type: "CONDOMINIUM", tenure: "FREEHOLD", area: "subang-jaya", year: 2017, units: 421, floors: 33, fee: 0.30, psf: 520, verified: false, desc: "Contemporary towers beside SS15 with rooftop pool and direct access to the Subang parade of colleges and cafés.", facilities: FAC.condo.slice(0, 13) },
    { slug: "sunway-velocity-two", name: "Sunway Velocity Two", developer: "Sunway Berhad", type: "SERVICED_RESIDENCE", tenure: "LEASEHOLD (99 yrs)", area: "cheras", year: 2020, units: 924, floors: 42, fee: 0.34, psf: 520, verified: true, desc: "Phase two of Sunway Velocity's integrated city with direct link bridge to Sunway Velocity Mall and Cochrane MRT.", facilities: FAC.condo.slice(0, 15) },
    { slug: "skyvillage-cheras", name: "Skyvillage @ Cheras", developer: "Ideal Property Group", type: "CONDOMINIUM", tenure: "FREEHOLD", area: "cheras", year: 2015, units: 688, floors: 30, fee: 0.22, psf: 430, verified: false, desc: "Value-led towers with podium retail along Jalan Cheras, walkable to Taman Mutiara MRT.", facilities: FAC.condo.slice(0, 11) },
    { slug: "m-suites-ampang", name: "M Suites, Ampang Hilir", developer: "Mah Sing Group", type: "CONDOMINIUM", tenure: "FREEHOLD", area: "ampang", year: 2016, units: 314, floors: 28, fee: 0.31, psf: 490, verified: false, desc: "Mah Sing's Ampang Hilir towers beside the embassy belt with city skyline views.", facilities: FAC.condo.slice(0, 12) },
    { slug: "shaftsbury-residences", name: "Shaftsbury Residences", developer: "Exsim Group", type: "SERVICED_RESIDENCE", tenure: "LEASEHOLD (99 yrs)", area: "cyberjaya", year: 2019, units: 1024, floors: 34, fee: 0.24, psf: 385, verified: false, desc: "Exsim's landmark twin towers in Cyberjaya's core with sky lounge, infinity pool and tech-campus tenants nearby.", facilities: FAC.condo.slice(0, 14) },
    { slug: "kinrara-residence", name: "Kinrara Residence", developer: "IJM Land", type: "TOWNHOUSE", tenure: "FREEHOLD", area: "puchong", year: 2013, units: 268, floors: 4, fee: 0.18, psf: 400, verified: false, desc: "Gated three-storey townhouse precinct in Bandar Kinrara with clubhouse and hill-fringe greenery.", facilities: ["24-Hour Security", "Clubhouse", "Swimming Pool", "Playground", "Landscaped Garden", "CCTV Surveillance"] },
    { slug: "metro-emerald-kajang", name: "Metro Emerald, Kajang 2", developer: "MRCB Land", type: "APARTMENT", tenure: "FREEHOLD", area: "kajang", year: 2021, units: 760, floors: 26, fee: 0.20, psf: 350, verified: false, desc: "MRCB township apartments opposite Metro Point with Kajang MRT and direct riverside park frontage.", facilities: FAC.condo.slice(0, 11) },
  ];
  const projectRows: Record<string, { id: string; floors: number }> = {};
  for (let i = 0; i < projects.length; i++) {
    const p = projects[i];
    const ar = areaRows[p.area];
    const a = areas.find((x) => x.slug === p.area)!;
    const row = await db.project.create({
      data: {
        slug: p.slug, name: p.name, developer: p.developer, type: p.type, tenure: p.tenure,
        areaId: ar.id, completionYear: p.year, totalUnits: p.units, floors: p.floors,
        blocks: 1 + (i % 3), maintenanceFee: p.fee, description: p.desc,
        facilities: JSON.stringify(p.facilities), image: IMG("condo_ext", i), images: imgList(["condo_ext", "facilities", "condo_int"], i, 4),
        latitude: a.lat + between(-0.004, 0.004), longitude: a.lng + between(-0.004, 0.004),
        medianPsf: p.psf, priceFrom: round(p.psf * between(650, 950), 1000),
        status: "ACTIVE", verified: p.verified, source: "EDITORIAL_RESEARCH",
        address: `${p.name}, ${a.name}, ${a.city}`,
      },
    });
    projectRows[p.slug] = { id: row.id, floors: p.floors };
  }

  // ================= PROPERTIES =================
  const AGENT_PHONE = ["+6012-335 8821", "+6019-772 4103", "+6013-448 9065"];
  const ag = (i: number) => agents[i % agents.length];
  type PropSeed = {
    t: string; area: string; project?: string; type: string; sale: boolean; price: number;
    orig?: number; bed: number; bath: number; cp: number; built: number; land?: number;
    floor?: number; tenure: string; furnish?: string; cond?: string; occ?: string; fee?: number;
    featured?: boolean; status?: string; verif?: string; agent: number; days: number;
    desc?: string;
  };
  const props: PropSeed[] = [
    // KLCC condos
    { t: "Setia Sky Residences — Tower B High Floor with Direct KLCC Park View", area: "klcc", project: "setia-sky-residences", type: "CONDOMINIUM", sale: true, price: 2150000, orig: 2280000, bed: 3, bath: 3, cp: 2, built: 1821, floor: 36, tenure: "FREEHOLD", furnish: "PARTLY_FURNISHED", cond: "WELL_MAINTAINED", occ: "VACANT", fee: 1100, featured: true, agent: 2, days: 4, verif: "VERIFIED", desc: "Corner unit on the 36th floor of Tower B with unobstructed KLCC Park and Twin Towers views through floor-to-ceiling glass. Timber flooring throughout the living hall, dry and wet kitchens, and a private lift lobby landing. Facilities deck includes the 50m lap pool, sky lounge and tennis court. Walking distance to Suria KLCC via the covered link." },
    { t: "The Troika — 2 Bedrooms Partial Furnish, Curved Tower Views", area: "klcc", project: "the-troika", type: "CONDOMINIUM", sale: true, price: 1680000, bed: 2, bath: 2, cp: 1, built: 1216, floor: 28, tenure: "FREEHOLD", furnish: "PARTLY_FURNISHED", cond: "WELL_MAINTAINED", occ: "OWNER_OCCUPIED", fee: 880, agent: 2, days: 11, desc: "Type B2 unit with the signature curved living room and city outlook. Upgraded kitchen cabinets and marble-look flooring in the hall. The Troika's iconic architecture and oversized facilities make it a KLCC landmark address." },
    { t: "Binjai 8 — Compact 1+1 Bedroom Investor Unit (Tenant in Place)", area: "klcc", project: "binjai-8", type: "CONDOMINIUM", sale: true, price: 760000, bed: 1, bath: 1, cp: 1, built: 726, floor: 22, tenure: "FREEHOLD", furnish: "FULLY_FURNISHED", cond: "WELL_MAINTAINED", occ: "TENANT_OCCUPIED", fee: 420, agent: 2, days: 18, desc: "Fully furnished 726 sqft unit tenanted at RM3,100/month until Aug 2026. Pool-side facing, efficient layout, walking distance to KLCC. Ideal entry into the KLCC rental belt." },
    // Mont Kiara
    { t: "10 Mont Kiara — Family 3+1 with Kiara Hills Outlook", area: "mont-kiara", project: "10-mont-kiara", type: "CONDOMINIUM", sale: true, price: 950000, orig: 998000, bed: 4, bath: 3, cp: 2, built: 1550, floor: 18, tenure: "FREEHOLD", furnish: "PARTLY_FURNISHED", cond: "RENOVATED", occ: "VACANT", fee: 465, featured: true, agent: 0, days: 6, desc: "Renovated family unit overlooking the hill greenery. Kitchen extended with granite tops, all bedrooms with built-ins. 10MK's 4.4-acre facilities include two pools, squash courts and a children's wading pool." },
    { t: "Solaris Mont Kiara — Loft-Style 2+1 beside Solaris Precinct", area: "mont-kiara", project: "solaris-mont-kiara", type: "CONDOMINIUM", sale: true, price: 720000, bed: 3, bath: 2, cp: 1, built: 1087, floor: 12, tenure: "FREEHOLD", furnish: "FULLY_FURNISHED", cond: "WELL_MAINTAINED", occ: "VACANT", fee: 305, agent: 0, days: 21, verif: "AGENT_SUBMITTED", desc: "Steps to Solaris Mont Kiara's bistros. Fully furnished with warm interiors, balcony facing the rooftop pool. High expat rental demand in this precinct." },
    { t: "Kiaraville — Garden View 3 Bedrooms for Families", area: "mont-kiara", project: "kiaraville", type: "CONDOMINIUM", sale: true, price: 810000, bed: 3, bath: 2, cp: 2, built: 1260, floor: 9, tenure: "FREEHOLD", furnish: "PARTLY_FURNISHED", cond: "WELL_MAINTAINED", occ: "OWNER_OCCUPIED", fee: 370, agent: 0, days: 9, featured: true },
    // Bangsar
    { t: "The Horizon Bangsar South — Skyline Corner 2 Bedrooms", area: "bangsar", project: "the-horizon-bangsar-south", type: "SERVICED_RESIDENCE", sale: true, price: 895000, bed: 2, bath: 2, cp: 1, built: 1026, floor: 31, tenure: "LEASEHOLD", furnish: "FULLY_FURNISHED", cond: "RENOVATED", occ: "VACANT", fee: 470, featured: true, agent: 1, days: 3, verif: "VERIFIED", desc: "High-floor corner unit with Bangsar South lake park and KL skyline views. Renovated with engineered timber and full built-ins. Direct link bridge to Bangsar Village and Kerinchi LRT." },
    { t: "Bangsar — Renovated 2-Storey Terrace at Jalan Tempinis (Bukit Bandaraya)", area: "bangsar", type: "TERRACE", sale: true, price: 2150000, bed: 4, bath: 4, cp: 3, built: 2300, land: 2080, tenure: "FREEHOLD", cond: "RENOVATED", occ: "OWNER_OCCUPIED", agent: 1, days: 14, featured: true, desc: "Fully renovated intermediate terrace in Bukit Bandaraya with open-plan kitchen, new roof and wiring, minutes to Bangsar Village. Quiet cul-de-sac position." },
    // Damansara Heights
    { t: "Damansara Heights — 2.5-Storey Bungalow on Gated Lane", area: "damansara-heights", type: "BUNGALOW", sale: true, price: 6800000, bed: 6, bath: 6, cp: 6, built: 5200, land: 8700, tenure: "FREEHOLD", cond: "WELL_MAINTAINED", occ: "OWNER_OCCUPIED", agent: 1, days: 27, verif: "VERIFIED", featured: true, desc: "Classic 1980s bungalow re-roofed and re-wired, pool added in 2019. Private garden with mature raintrees, minutes to DC Mall and Pusat Bandar Damansara MRT." },
    { t: "DC Residences — Studio Suite above DC Mall", area: "damansara-heights", project: "damansara-city-residences", type: "SERVICED_RESIDENCE", sale: true, price: 690000, bed: 1, bath: 1, cp: 1, built: 551, floor: 21, tenure: "FREEHOLD", furnish: "FULLY_FURNISHED", cond: "NEW", occ: "VACANT", fee: 380, agent: 2, days: 8 },
    // Petaling Jaya
    { t: "Casa Tropicana — Pool View 3 Bedrooms with Mall Access", area: "petaling-jaya", project: "casa-tropicana", type: "CONDOMINIUM", sale: true, price: 615000, orig: 645000, bed: 3, bath: 2, cp: 2, built: 1166, floor: 14, tenure: "FREEHOLD", furnish: "PARTLY_FURNISHED", cond: "WELL_MAINTAINED", occ: "VACANT", fee: 340, agent: 1, days: 5, featured: true },
    { t: "Petaling Jaya SS? (Section) 14 — Original Condition Single Storey Terrace", area: "petaling-jaya", type: "TERRACE", sale: true, price: 985000, bed: 3, bath: 2, cp: 2, built: 1400, land: 1600, tenure: "FREEHOLD", cond: "NEEDS_REFURBISHMENT", occ: "TENANT_OCCUPIED", agent: 1, days: 33, desc: "Single-storey terrace in central SS? (Section) 14 on a quiet lane. Original condition — ideal for renovation. Walking distance to Jaya One and Asia Jaya LRT." },
    { t: "The Waverly Tropicana — Golf Course Facing 2+1", area: "petaling-jaya", project: "the-waverly-tropicana", type: "CONDOMINIUM", sale: true, price: 745000, bed: 3, bath: 2, cp: 2, built: 1250, floor: 17, tenure: "FREEHOLD", furnish: "PARTLY_FURNISHED", cond: "WELL_MAINTAINED", occ: "VACANT", fee: 450, agent: 0, days: 16 },
    // Damansara Utama
    { t: "Damansara Uptown — 2-Storey Terrace House (Uptown Edge)", area: "damansara-utama", type: "TERRACE", sale: true, price: 1480000, bed: 4, bath: 3, cp: 2, built: 1800, land: 1700, tenure: "LEASEHOLD", cond: "WELL_MAINTAINED", occ: "OWNER_OCCUPIED", agent: 1, days: 12, featured: true },
    { t: "Uptown Residences — Compact 1 Bedroom beside MRT", area: "damansara-utama", project: "kwasa-damansara-residences", type: "SERVICED_RESIDENCE", sale: true, price: 465000, bed: 1, bath: 1, cp: 1, built: 550, floor: 19, tenure: "LEASEHOLD", furnish: "FULLY_FURNISHED", cond: "NEW", occ: "VACANT", fee: 220, agent: 2, days: 7 },
    // Subang Jaya
    { t: "Subang Jaya SS15 — Extended 2-Storey Terrace beside College Belt", area: "subang-jaya", type: "TERRACE", sale: true, price: 1150000, orig: 1210000, bed: 4, bath: 3, cp: 3, built: 1900, land: 1600, tenure: "FREEHOLD", cond: "RENOVATED", occ: "OWNER_OCCUPIED", agent: 0, days: 10, featured: true, desc: "Renovated with kitchen extension, new tiles and CCTV. Intermediate unit on a wide SS15 lane, five minutes' walk to SS15 LRT and Taylor's College." },
    { t: "The W Subang — Sky Pool Facing 2 Bedrooms", area: "subang-jaya", project: "the-w-subang", type: "CONDOMINIUM", sale: true, price: 560000, bed: 2, bath: 2, cp: 1, built: 915, floor: 25, tenure: "FREEHOLD", furnish: "PARTLY_FURNISHED", cond: "WELL_MAINTAINED", occ: "VACANT", fee: 285, agent: 0, days: 20 },
    // Shah Alam
    { t: "Shah Alam Seksyen 7 — Double Storey Terrace near i-City", area: "shah-alam", type: "TERRACE", sale: true, price: 520000, bed: 4, bath: 3, cp: 2, built: 1500, land: 1400, tenure: "FREEHOLD", cond: "WELL_MAINTAINED", occ: "OWNER_OCCUPIED", agent: 1, days: 24, featured: true },
    { t: "Shah Alam Seksyen 9 — Classic 1960s Bungalow Lot", area: "shah-alam", type: "BUNGALOW", sale: true, price: 1650000, bed: 5, bath: 4, cp: 4, built: 3200, land: 6200, tenure: "FREEHOLD", cond: "NEEDS_REFURBISHMENT", occ: "VACANT", agent: 1, days: 41 },
    // Cheras
    { t: "Sunway Velocity Two — Direct Mall Link 2 Bedrooms", area: "cheras", project: "sunway-velocity-two", type: "SERVICED_RESIDENCE", sale: true, price: 598000, bed: 2, bath: 2, cp: 1, built: 850, floor: 29, tenure: "LEASEHOLD", furnish: "FULLY_FURNISHED", cond: "NEW", occ: "VACANT", fee: 300, agent: 2, days: 2, featured: true, verif: "VERIFIED" },
    { t: "Skyvillage Cheras — Value 3 Bedrooms 5 mins to MRT", area: "cheras", project: "skyvillage-cheras", type: "CONDOMINIUM", sale: true, price: 445000, orig: 468000, bed: 3, bath: 2, cp: 1, built: 1050, floor: 11, tenure: "FREEHOLD", furnish: "UNFURNISHED", cond: "WELL_MAINTAINED", occ: "VACANT", fee: 230, agent: 2, days: 13 },
    // Ampang
    { t: "M Suites Ampang Hilir — City View 2+1 with Balcony", area: "ampang", project: "m-suites-ampang", type: "CONDOMINIUM", sale: true, price: 520000, bed: 3, bath: 2, cp: 1, built: 1050, floor: 16, tenure: "FREEHOLD", furnish: "PARTLY_FURNISHED", cond: "WELL_MAINTAINED", occ: "OWNER_OCCUPIED", fee: 330, agent: 2, days: 17 },
    { t: "Ampang — Corner 2-Storey Terrace on Quiet Crescent", area: "ampang", type: "TERRACE", sale: true, price: 890000, bed: 4, bath: 3, cp: 3, built: 1900, land: 2400, tenure: "FREEHOLD", cond: "WELL_MAINTAINED", occ: "OWNER_OCCUPIED", agent: 0, days: 26 },
    // Puchong
    { t: "Kinrara Residence — 3-Storey Townhouse with Roof Terrace", area: "puchong", project: "kinrara-residence", type: "TOWNHOUSE", sale: true, price: 898000, bed: 5, bath: 4, cp: 2, built: 2240, tenure: "FREEHOLD", cond: "WELL_MAINTAINED", occ: "VACANT", fee: 400, agent: 1, days: 15, featured: true },
    { t: "Puchong Bandar Puteri — 2-Storey Terrace near AEON", area: "puchong", type: "TERRACE", sale: true, price: 680000, bed: 4, bath: 3, cp: 2, built: 1650, land: 1440, tenure: "LEASEHOLD", cond: "WELL_MAINTAINED", occ: "TENANT_OCCUPIED", agent: 1, days: 22 },
    // Cyberjaya
    { t: "Shaftsbury Residences — High Floor Studio for Tech Tenant Market", area: "cyberjaya", project: "shaftsbury-residences", type: "SERVICED_RESIDENCE", sale: true, price: 315000, bed: 1, bath: 1, cp: 1, built: 480, floor: 27, tenure: "LEASEHOLD", furnish: "FULLY_FURNISHED", cond: "NEW", occ: "VACANT", fee: 130, agent: 2, days: 19 },
    { t: "Cyberjaya — Garden Townhouse near Lake Gardens", area: "cyberjaya", type: "TOWNHOUSE", sale: true, price: 520000, bed: 4, bath: 3, cp: 2, built: 1720, tenure: "LEASEHOLD", cond: "WELL_MAINTAINED", occ: "VACANT", agent: 1, days: 30 },
    // Kajang
    { t: "Metro Emerald Kajang 2 — Brand New 2021 3 Bedrooms opposite Metro Point", area: "kajang", project: "metro-emerald-kajang", type: "APARTMENT", sale: true, price: 330000, bed: 3, bath: 2, cp: 1, built: 950, floor: 14, tenure: "FREEHOLD", furnish: "UNFURNISHED", cond: "NEW", occ: "VACANT", fee: 190, agent: 0, days: 9 },
    { t: "Kajang Sungai Chua — 2-Storey Terrace with Extended Kitchen", area: "kajang", type: "TERRACE", sale: true, price: 470000, bed: 4, bath: 3, cp: 2, built: 1500, land: 1360, tenure: "FREEHOLD", cond: "RENOVATED", occ: "OWNER_OCCUPIED", agent: 0, days: 18 },
    // Seri Kembangan
    { t: "Seri Kembangan — 2-Storey Terrace near The Mines", area: "seri-kembangan", type: "TERRACE", sale: true, price: 720000, bed: 4, bath: 3, cp: 3, built: 1800, land: 1560, tenure: "LEASEHOLD", cond: "WELL_MAINTAINED", occ: "OWNER_OCCUPIED", agent: 0, days: 23 },
    { t: "Serdang Raya — Condo 2 Bedrooms beside MRT", area: "seri-kembangan", type: "CONDOMINIUM", sale: true, price: 398000, bed: 2, bath: 2, cp: 1, built: 860, floor: 10, tenure: "LEASEHOLD", furnish: "PARTLY_FURNISHED", cond: "WELL_MAINTAINED", occ: "VACANT", fee: 210, agent: 0, days: 28 },
    // Setapak
    { t: "Setapak Danau Kota — Lake View 3 Bedrooms", area: "setapak", type: "CONDOMINIUM", sale: true, price: 360000, bed: 3, bath: 2, cp: 1, built: 940, floor: 20, tenure: "LEASEHOLD", furnish: "FULLY_FURNISHED", cond: "WELL_MAINTAINED", occ: "TENANT_OCCUPIED", fee: 180, agent: 2, days: 25 },
    { t: "Wangsa Maju — Guarded 2-Storey Terrace near LRT", area: "setapak", type: "TERRACE", sale: true, price: 560000, bed: 3, bath: 2, cp: 2, built: 1450, land: 1320, tenure: "FREEHOLD", cond: "WELL_MAINTAINED", occ: "OWNER_OCCUPIED", agent: 2, days: 31 },
    // Old Klang Road
    { t: "Old Klang Road — Renovated 2-Storey Terrace off Jalan Klang Lama", area: "old-klang-road", type: "TERRACE", sale: true, price: 1050000, bed: 4, bath: 4, cp: 2, built: 1850, land: 1560, tenure: "FREEHOLD", cond: "RENOVATED", occ: "VACANT", agent: 1, days: 6, featured: true },
    { t: "Kuchai Lama — 2 Bedrooms Investor Unit near Mid Valley", area: "old-klang-road", type: "CONDOMINIUM", sale: true, price: 470000, orig: 495000, bed: 2, bath: 2, cp: 1, built: 830, floor: 13, tenure: "LEASEHOLD", furnish: "FULLY_FURNISHED", cond: "WELL_MAINTAINED", occ: "TENANT_OCCUPIED", fee: 240, agent: 1, days: 20 },
    // PENDING submissions (appear in Approval Center)
    { t: "Vortex KLCC — Sky Gym Level? (Level) 43 Two Bedroom", area: "klcc", project: "vortex-klcc", type: "SERVICED_RESIDENCE", sale: true, price: 890000, bed: 2, bath: 2, cp: 1, built: 952, floor: 33, tenure: "FREEHOLD", furnish: "PARTLY_FURNISHED", cond: "WELL_MAINTAINED", occ: "VACANT", fee: 560, agent: 2, days: 1, status: "PENDING", verif: "AGENT_SUBMITTED" },
    { t: "Pandan Indah — 2-Storey Terrace Owner Listing", area: "cheras", type: "TERRACE", sale: true, price: 640000, bed: 4, bath: 3, cp: 2, built: 1600, land: 1400, tenure: "FREEHOLD", cond: "WELL_MAINTAINED", occ: "OWNER_OCCUPIED", agent: 0, days: 1, status: "PENDING", verif: "AGENT_SUBMITTED" },
    { t: "Subang USJ 1 — Single Storey Terrace below RM450k", area: "subang-jaya", type: "TERRACE", sale: true, price: 438000, bed: 3, bath: 2, cp: 2, built: 1200, land: 1300, tenure: "FREEHOLD", cond: "NEEDS_REFURBISHMENT", occ: "VACANT", agent: 1, days: 1, status: "PENDING", verif: "AGENT_SUBMITTED" },
    { t: "Puchong Bandar Kinrara 5 — Corner Terrace New Paint", area: "puchong", type: "TERRACE", sale: true, price: 710000, bed: 4, bath: 3, cp: 2, built: 1700, land: 1800, tenure: "FREEHOLD", cond: "WELL_MAINTAINED", occ: "OWNER_OCCUPIED", agent: 1, days: 1, status: "PENDING", verif: "AGENT_SUBMITTED" },
    { t: "Cyberjaya Avenue Crest — 1 Bedroom Rental Yield Unit", area: "cyberjaya", type: "SERVICED_RESIDENCE", sale: true, price: 285000, bed: 1, bath: 1, cp: 1, built: 451, floor: 18, tenure: "LEASEHOLD", furnish: "FULLY_FURNISHED", cond: "NEW", occ: "VACANT", fee: 120, agent: 2, days: 1, status: "PENDING", verif: "AGENT_SUBMITTED" },
    { t: "Kajang Hillpark — Semi Furnished 2-Storey Terrace", area: "kajang", type: "TERRACE", sale: true, price: 495000, bed: 4, bath: 3, cp: 2, built: 1400, land: 1320, tenure: "FREEHOLD", cond: "WELL_MAINTAINED", occ: "OWNER_OCCUPIED", agent: 0, days: 1, status: "PENDING", verif: "AGENT_SUBMITTED" },
    // SOLD examples
    { t: "Binjai 8 — SOLD: Park Facing 2 Bedrooms (Closed Sep 2025)", area: "klcc", project: "binjai-8", type: "CONDOMINIUM", sale: true, price: 820000, bed: 2, bath: 2, cp: 1, built: 868, floor: 17, tenure: "FREEHOLD", furnish: "PARTLY_FURNISHED", cond: "WELL_MAINTAINED", occ: "VACANT", fee: 490, agent: 2, days: 75, status: "SOLD" },
    { t: "Casa Tropicana — SOLD: Garden Deck 2+1 (Closed Aug 2025)", area: "petaling-jaya", project: "casa-tropicana", type: "CONDOMINIUM", sale: true, price: 570000, bed: 3, bath: 2, cp: 2, built: 1100, floor: 8, tenure: "FREEHOLD", furnish: "PARTLY_FURNISHED", cond: "WELL_MAINTAINED", occ: "VACANT", fee: 330, agent: 1, days: 92, status: "SOLD" },
    { t: "SS15 Subang — SOLD: Renovated Terrace (Closed Oct 2025)", area: "subang-jaya", type: "TERRACE", sale: true, price: 1180000, bed: 4, bath: 3, cp: 3, built: 1850, land: 1600, tenure: "FREEHOLD", cond: "RENOVATED", occ: "VACANT", agent: 0, days: 60, status: "SOLD" },
    // RENTALS
    { t: "10 Mont Kiara — Fully Furnished 3+1 for Rent (Expat Family)", area: "mont-kiara", project: "10-mont-kiara", type: "CONDOMINIUM", sale: false, price: 4200, bed: 4, bath: 3, cp: 2, built: 1550, floor: 21, tenure: "FREEHOLD", furnish: "FULLY_FURNISHED", cond: "WELL_MAINTAINED", occ: "VACANT", fee: 465, agent: 0, days: 5, featured: true },
    { t: "Solaris Mont Kiara — Studio for Rent beside Solaris", area: "mont-kiara", project: "solaris-mont-kiara", type: "CONDOMINIUM", sale: false, price: 2100, bed: 1, bath: 1, cp: 1, built: 620, floor: 15, tenure: "FREEHOLD", furnish: "FULLY_FURNISHED", cond: "WELL_MAINTAINED", occ: "VACANT", fee: 200, agent: 0, days: 12 },
    { t: "The Horizon Bangsar South — 2 Bedrooms for Rent (Corporate)", area: "bangsar", project: "the-horizon-bangsar-south", type: "SERVICED_RESIDENCE", sale: false, price: 3400, bed: 2, bath: 2, cp: 1, built: 1026, floor: 24, tenure: "LEASEHOLD", furnish: "FULLY_FURNISHED", cond: "RENOVATED", occ: "VACANT", fee: 470, agent: 1, days: 8 },
    { t: "Setia Sky Residences — 2+1 Serviced Rental with KLCC View", area: "klcc", project: "setia-sky-residences", type: "CONDOMINIUM", sale: false, price: 5600, bed: 3, bath: 2, cp: 1, built: 1216, floor: 30, tenure: "FREEHOLD", furnish: "FULLY_FURNISHED", cond: "RENOVATED", occ: "VACANT", fee: 760, agent: 2, days: 3 },
    { t: "Sunway Velocity Two — Compact 1 Bedroom for Rent", area: "cheras", project: "sunway-velocity-two", type: "SERVICED_RESIDENCE", sale: false, price: 1750, bed: 1, bath: 1, cp: 1, built: 550, floor: 18, tenure: "LEASEHOLD", furnish: "FULLY_FURNISHED", cond: "NEW", occ: "VACANT", fee: 160, agent: 2, days: 14 },
    { t: "SS15 Subang — Walk to LRT Spacious 2-Storey House for Rent", area: "subang-jaya", type: "TERRACE", sale: false, price: 2800, bed: 4, bath: 3, cp: 3, built: 1850, land: 1600, tenure: "FREEHOLD", furnish: "PARTLY_FURNISHED", cond: "WELL_MAINTAINED", occ: "VACANT", agent: 0, days: 17 },
    { t: "Shaftsbury Cyberjaya — Fully Furnished Studio for Rent", area: "cyberjaya", project: "shaftsbury-residences", type: "SERVICED_RESIDENCE", sale: false, price: 1250, bed: 1, bath: 1, cp: 1, built: 480, floor: 22, tenure: "LEASEHOLD", furnish: "FULLY_FURNISHED", cond: "NEW", occ: "VACANT", fee: 130, agent: 2, days: 11 },
    { t: "Casa Tropicana — 3 Bedrooms for Rent near Mall", area: "petaling-jaya", project: "casa-tropicana", type: "CONDOMINIUM", sale: false, price: 2500, bed: 3, bath: 2, cp: 2, built: 1166, floor: 10, tenure: "FREEHOLD", furnish: "FULLY_FURNISHED", cond: "WELL_MAINTAINED", occ: "VACANT", fee: 340, agent: 1, days: 9 },
    { t: "Kuchai Lama — 2 Bedrooms for Rent near Mid Valley", area: "old-klang-road", type: "CONDOMINIUM", sale: false, price: 1900, bed: 2, bath: 2, cp: 1, built: 830, floor: 12, tenure: "LEASEHOLD", furnish: "FULLY_FURNISHED", cond: "WELL_MAINTAINED", occ: "VACANT", fee: 240, agent: 1, days: 19 },
    { t: "Wangsa Maju — Family Terrace for Rent near LRT & TAR UMT", area: "setapak", type: "TERRACE", sale: false, price: 2000, bed: 3, bath: 2, cp: 2, built: 1450, land: 1320, tenure: "FREEHOLD", furnish: "PARTLY_FURNISHED", cond: "WELL_MAINTAINED", occ: "VACANT", agent: 0, days: 22 },
  ];

  const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70);
  const imgFor = (p: PropSeed, i: number) => {
    if (p.type === "TERRACE") return imgList(["terrace", "bedroom", "condo_int"], i, 4);
    if (p.type === "SEMI_DETACHED") return imgList(["semid", "bedroom", "facilities"], i, 4);
    if (p.type === "BUNGALOW") return imgList(["bungalow", "bedroom", "facilities"], i, 4);
    if (p.type === "TOWNHOUSE") return imgList(["terrace", "facilities", "bedroom"], i, 4);
    return imgList(["condo_ext", "condo_int", "bedroom", "facilities"], i, 5);
  };
  const propIds: Record<number, { id: string; price: number; areaId: string | null; sale: boolean; agentId: string }> = {};
  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    const a = areas.find((x) => x.slug === p.area)!;
    const agent = ag(p.agent);
    const priceHistory = p.orig
      ? JSON.stringify([
          { price: p.orig, date: daysAgo(p.days + 30).toISOString() },
          { price: p.price, date: daysAgo(p.days).toISOString() },
        ])
      : null;
    const row = await db.property.create({
      data: {
        slug: `${slugify(p.t)}-${i + 1}`, title: p.t,
        description: p.desc || `${p.bed} bedroom / ${p.bath} bathroom ${p.type.toLowerCase().replace(/_/g, " ")} in ${a.name}. ${p.sale ? "Asking price RM" + p.price.toLocaleString("en-MY") + ". " : "Rental RM" + p.price.toLocaleString("en-MY") + "/month. "}Contact the listed agent for viewing arrangements and full unit particulars.`,
        listingType: p.sale ? "SALE" : "RENT", propertyType: p.type, price: p.price, originalPrice: p.orig || null,
        priceHistory, areaId: areaRows[p.area].id, projectId: p.project ? projectRows[p.project].id : null,
        address: `${a.name}, ${a.city}`, postcode: a.postcode, city: a.city, state: a.state,
        latitude: a.lat + between(-0.005, 0.005), longitude: a.lng + between(-0.005, 0.005),
        bedrooms: p.bed, bathrooms: p.bath, carParks: p.cp, builtUp: p.built, landArea: p.land || null,
        floor: p.floor || null, totalFloors: p.floor ? 38 : null, tenure: p.tenure,
        furnish: p.furnish || null, condition: p.cond || null, occupancy: p.occ || null,
        maintenanceFee: p.fee || null, facilities: JSON.stringify(p.type.match(/CONDO|SERVICED|APARTMENT/) ? FAC.condo.slice(0, 10) : ["24-Hour Security", "Playground", "Landscaped Garden"]),
        images: imgFor(p, i), videoUrl: null,
        agentId: agent.id, agentName: agent.name, agentPhone: agent.phone, agentWhatsapp: agent.phone, agentEmail: agent.email, agency: agent.agency,
        status: p.status || "ACTIVE", verification: p.verif || "AGENT_SUBMITTED", source: "AGENT_SUBMIT",
        featured: !!p.featured, viewCount: Math.floor(between(40, 900)),
        postedAt: daysAgo(p.days), expiresAt: daysAhead(90 - p.days > 0 ? 90 - p.days : 10),
        createdAt: daysAgo(p.days), updatedAt: daysAgo(Math.max(0, p.days - 2)),
      },
    });
    propIds[i] = { id: row.id, price: p.price, areaId: areaRows[p.area].id, sale: p.sale, agentId: agent.id };
  }

  // ================= TRANSACTIONS (sample) =================
  const txTypes = ["CONDOMINIUM", "TERRACE", "SEMI_DETACHED", "BUNGALOW", "APARTMENT"];
  for (const a of areas) {
    for (let t = 0; t < 11; t++) {
      const type = txTypes[t % txTypes.length];
      const size = type.includes("CONDO") || type === "APARTMENT" ? round(between(650, 1400), 10) : round(between(1300, 2600), 10);
      const psf = round(a.medianPsf * between(0.85, 1.15), 1);
      const price = round(psf * size, 1000);
      await db.transaction.create({
        data: {
          date: monthsAgo(Math.floor(t * 2.1)), price, psf, size, propertyType: type,
          tenure: rand() > 0.3 ? "FREEHOLD" : "LEASEHOLD", bedrooms: size > 1200 ? 4 : 3,
          address: `${a.name}, ${a.city}`, projectName: null, areaId: areaRows[a.slug].id,
          state: a.state, source: "NAPIC (sample)", verified: false, isSample: true,
        },
      });
    }
  }

  // ================= MARKET STATISTICS (sample) =================
  const stat = async (period: string, scope: string, scopeValue: string, medianPrice: number, medianPsf: number, volume: number, yoy?: number) =>
    db.marketStatistic.upsert({
      where: { period_scope_scopeValue: { period, scope, scopeValue } },
      create: { period, scope, scopeValue, medianPrice: round(medianPrice, 500), avgPrice: round(medianPrice * 1.08, 500), medianPsf: round(medianPsf, 1), volume, yoyChange: yoy ?? null, source: "NAPIC (sample)", verified: false },
      update: {},
    });
  // National 24 months
  for (let m = 23; m >= 0; m--) {
    const base = 448000 + (23 - m) * 2900 + Math.sin(m / 3) * 4000;
    const period = monthsAgo(m).toISOString().slice(0, 7);
    await stat(period, "NATIONAL", "Malaysia", base, 415 + (23 - m) * 0.6, Math.round(30500 + Math.sin(m / 2.4) * 5200 + (23 - m) * 190));
  }
  // yoy for latest national
  const nat = await db.marketStatistic.findMany({ where: { scope: "NATIONAL" }, orderBy: { period: "desc" } });
  for (const s of nat) {
    const yoy = nat.find((x) => x.period === `${parseInt(s.period) - 1}${s.period.slice(4)}`);
    if (yoy) await db.marketStatistic.update({ where: { id: s.id }, data: { yoyChange: Math.round(((s.medianPrice - yoy.medianPrice) / yoy.medianPrice) * 1000) / 10 } });
  }
  // States (12 months)
  for (const [st, psf, price] of [["Kuala Lumpur", 745, 780000], ["Selangor", 425, 560000], ["Johor", 330, 420000], ["Penang", 480, 590000]] as const) {
    for (let m = 11; m >= 0; m--) {
      const period = monthsAgo(m).toISOString().slice(0, 7);
      await stat(period, "STATE", st, price + (11 - m) * (price * 0.0022), psf + (11 - m) * (psf * 0.0024), Math.round(between(2400, 5200)));
    }
  }
  // Areas (12 months) from current medianPsf
  for (const a of areas) {
    const cur = a.medianPsf;
    for (let m = 11; m >= 0; m--) {
      const psf = cur * (1 - (11 - m) * (a.yoy / 100) / 12);
      const period = monthsAgo(m).toISOString().slice(0, 7);
      await stat(period, "AREA", a.slug, psf * 980, psf, Math.max(6, Math.round(a.vol / 12 * between(0.7, 1.3))));
    }
  }
  // Types (12 months)
  for (const [type, psf, price] of [["CONDOMINIUM", 520, 640000], ["APARTMENT", 330, 350000], ["TERRACE", 420, 780000], ["SEMI_DETACHED", 460, 1450000], ["BUNGALOW", 480, 3200000]] as const) {
    for (let m = 11; m >= 0; m--) {
      const period = monthsAgo(m).toISOString().slice(0, 7);
      await stat(period, "TYPE", type, price + (11 - m) * (price * 0.0016), psf + (11 - m) * (psf * 0.0018), Math.round(between(1800, 7400)));
    }
  }

  // ================= RATE RECORDS (BNM OPR / SBR) =================
  const rates: [string, number, number, string][] = [
    ["2024-01-24", 3.0, 2.75, "MPC maintained OPR at 3.00%"],
    ["2024-03-06", 3.0, 2.75, "MPC maintained OPR at 3.00%"],
    ["2024-05-01", 3.0, 2.75, "MPC maintained OPR at 3.00%"],
    ["2024-06-19", 3.0, 2.75, "MPC maintained OPR at 3.00%"],
    ["2024-07-24", 3.0, 2.75, "MPC maintained OPR at 3.00%"],
    ["2024-09-26", 3.0, 2.75, "MPC maintained OPR at 3.00%"],
    ["2024-11-06", 3.0, 2.75, "MPC maintained OPR at 3.00%"],
    ["2025-01-22", 3.0, 2.75, "MPC maintained OPR at 3.00%"],
    ["2025-03-06", 3.0, 2.75, "MPC maintained OPR at 3.00%"],
    ["2025-04-29", 2.75, 2.5, "MPC reduced OPR to 2.75%"],
    ["2025-07-09", 2.75, 2.5, "MPC maintained OPR at 2.75%"],
    ["2025-09-04", 2.75, 2.5, "MPC maintained OPR at 2.75%"],
    ["2025-11-06", 2.75, 2.5, "MPC maintained OPR at 2.75%"],
  ];
  for (const [d, opr, sbr, note] of rates) {
    await db.rateRecord.create({ data: { date: new Date(d), opr, sbr, note, source: "Bank Negara Malaysia" } });
  }

  // ================= BANKS & LOAN PRODUCTS =================
  const banks: { name: string; code: string; site: string; blr: number | null; bench: string; desc: string; products: { name: string; type: string; from: number; to: number; margin: number; tenure: number; lockIn: number; elig: string; feats: string[] }[] }[] = [
    { name: "Maybank", code: "MAYBANK", site: "https://www.maybank2u.com.my", blr: 6.88, bench: "SBR + spread", desc: "Malaysia's largest bank by assets; wide home loan suite including Islamic HouzKEY financing.", products: [
      { name: "Maybank Home Loan", type: "CONVENTIONAL", from: 3.88, to: 4.28, margin: 90, tenure: 35, lockIn: 3, elig: "Age 21-65 at application; DSR max ~70% (tiered by income)", feats: ["Flexi redraw with Maybank2u link", "MRTA/MLTA financing available", "Max tenure to age 70"] },
      { name: "HouzKEY (Islamic)", type: "ISLAMIC", from: 3.95, to: 4.35, margin: 100, tenure: 35, lockIn: 5, elig: "First/second residential property; Musyarakah Mutanaqisah structure", feats: ["Up to 100% margin for eligible buyers", "Ownership via Musyarakah Mutanaqisah", "No early settlement penalty after lock-in"] },
    ] },
    { name: "CIMB Bank", code: "CIMB", site: "https://www.cimb.com.my", blr: 6.85, bench: "SBR + spread", desc: "Comprehensive conventional and Islamic home financing with STEP and ARABESQUE product lines.", products: [
      { name: "CIMB HomeSTEP-i (Islamic)", type: "ISLAMIC", from: 3.79, to: 4.15, margin: 90, tenure: 35, lockIn: 3, elig: "Age 18-70 at maturity; DSR max 65-75% by income band", feats: ["COMO savings link", "Free refinancing within lock-in (T&C)", "Joint applicant support"] },
      { name: "CIMB Home Flexi Loan", type: "CONVENTIONAL", from: 3.85, to: 4.25, margin: 90, tenure: 35, lockIn: 3, elig: "Age 21-65; minimum income RM24,000/year? (RM2,000/mth)", feats: ["FlexiLink current account redraw", "Under-construction and subsale eligible", "Max tenure to age 70"] },
    ] },
    { name: "Public Bank", code: "PBB", site: "https://www.pbebank.com", blr: 6.82, bench: "SBR + spread", desc: "Strong mortgage book among Malaysian banks; efficient processing for subsale transactions.", products: [
      { name: "Public Bank Home Loan", type: "CONVENTIONAL", from: 3.78, to: 4.18, margin: 90, tenure: 35, lockIn: 3, elig: "Age 18-60 at application; DSR max 70%", feats: ["Priority processing for completed properties", "Free fire insurance first year? (t&c)", "Progressive interest for under-construction"] },
      { name: "Public Islamic Home Financing-i", type: "ISLAMIC", from: 3.82, to: 4.20, margin: 90, tenure: 35, lockIn: 3, elig: "Age 18-65; Shariah-compliant Bai Bithaman Ajil structure", feats: ["Fixed profit rate option", "Refinance package available", "Partial prepayment allowed"] },
    ] },
    { name: "RHB Bank", code: "RHB", site: "https://www.rhbgroup.com", blr: 6.88, bench: "SBR + spread", desc: "RHB Home Plus with cashback? (cash back) and flexi features for refinancing customers.", products: [
      { name: "RHB Home Plus", type: "CONVENTIONAL", from: 3.85, to: 4.35, margin: 90, tenure: 35, lockIn: 3, elig: "Age 21-60; income min RM3,000/month", feats: ["Flexi-extra redraw facility", "Zest-i Islamic variant available", "Combo loan for higher eligibility"] },
    ] },
    { name: "Hong Leong Bank", code: "HLB", site: "https://www.hlb.com.my", blr: 6.87, bench: "SBR + spread", desc: "Digital-forward mortgage processing with HLB Home? (HomeZ) flexi options.", products: [
      { name: "HLB Mortgage Plus", type: "CONVENTIONAL", from: 3.82, to: 4.30, margin: 90, tenure: 35, lockIn: 3, elig: "Age 21-65 at maturity; DSR max 70% (higher for income >RM10k)", feats: ["Next-day e-approval (indicative)", "Overpayment redraw anytime", "Islamic i-Home variant"] },
    ] },
    { name: "AmBank", code: "AMBANK", site: "https://www.ambank.com.my", blr: 6.90, bench: "SBR + spread", desc: "AmHome flexi packages with competitive first-2-year rates.", products: [
      { name: "AmHome Flexi", type: "CONVENTIONAL", from: 3.75, to: 4.25, margin: 90, tenure: 35, lockIn: 3, elig: "Age 18-65; DSR max 65-75% (tiered)", feats: ["Introductory fixed 2 years? (t&c)", "AmHome Multi-Property for up to 2 properties", "AmHome-i Islamic option available"] },
    ] },
    { name: "Alliance Bank", code: "ALLIANCE", site: "https://www.alliancebank.com.my", blr: 6.85, bench: "SBR + spread", desc: "Alliance Bank Home? (First Home) packages targeted at first-time buyers.", products: [
      { name: "Alliance Home Loan", type: "CONVENTIONAL", from: 3.80, to: 4.20, margin: 90, tenure: 35, lockIn: 3, elig: "Age 21-60; minimum annual income RM36,000", feats: ["First-home bundle rate discount", "Max margin 90% (MRTA-backed 95%? t&c)", "Fast-track subsale assessment"] },
    ] },
    { name: "Bank Islam", code: "BIMB", site: "https://www.bankislam.com", blr: null, bench: "SBR-based profit rate", desc: "Malaysia's pioneer Islamic bank; Syariah-compliant home financing (BBA/Tawarruq).", products: [
      { name: "Bank Islam Home Financing-i", type: "ISLAMIC", from: 3.70, to: 4.10, margin: 90, tenure: 35, lockIn: 3, elig: "Age 18-65 at maturity; Malaysians with fixed income", feats: ["Fully Shariah-compliant Tawarruq", "Joint financing with siblings/parents", "Government servant special rates (T&C)"] },
    ] },
    { name: "HSBC Malaysia", code: "HSBC", site: "https://www.hsbc.com.my", blr: 6.85, bench: "SBR + spread", desc: "Premier banking mortgages with preferential rates for Premier customers.", products: [
      { name: "HSBC Home Loan", type: "CONVENTIONAL", from: 3.70, to: 4.10, margin: 90, tenure: 35, lockIn: 3, elig: "Age 18-65 at maturity; Premier customers get best tier", feats: ["Premier rate tiers", "AmanahMP Islamic option", "Cross-border Premier support"] },
    ] },
    { name: "Standard Chartered Malaysia", code: "SCB", site: "https://www.sc.com/my", blr: 6.88, bench: "SBR + spread", desc: "Priority banking mortgages with structured rate options.", products: [
      { name: "SC Home Loan", type: "CONVENTIONAL", from: 3.72, to: 4.15, margin: 90, tenure: 35, lockIn: 3, elig: "Age 21-65; Priority Banking preferred", feats: ["Fixed-then-floating packages", "Saadiqah Islamic financing", "Refinance top-up facility"] },
    ] },
  ];
  for (let bi = 0; bi < banks.length; bi++) {
    const b = banks[bi];
    const row = await db.bank.create({
      data: { name: b.name, code: b.code, website: b.site, blr: b.blr, benchmark: b.bench, description: b.desc, lastVerified: daysAgo(6 + bi) },
    });
    for (let pi = 0; pi < b.products.length; pi++) {
      const p = b.products[pi];
      await db.loanProduct.create({
        data: {
          bankId: row.id, name: p.name, type: p.type, rateFrom: p.from, rateTo: p.to,
          margin: p.margin, maxTenure: p.tenure, minLoanAmount: 50000, maxLoanAmount: 5000000,
          lockInYears: p.lockIn,
          fees: JSON.stringify([{ label: "Stamp duty on loan agreement", value: "0.5% of loan" }, { label: "Mortgage reducing term assurance (MRTA)", value: "Optional, financeable" }, { label: "Valuation fee", value: "Per bank panel rate" }]),
          eligibility: p.elig,
          features: JSON.stringify(p.feats),
          sourceUrl: b.site, lastVerified: daysAgo(6 + bi), active: true,
        },
      });
    }
  }

  // ================= BLOG =================
  const blogCats = ["Malaysia Property Market", "Subsale Buying Guides", "Selling Property Guides", "Home Loan & Banking", "Property Investment", "Legal & Property Ownership", "Condominium Reviews", "Area & Location Guides", "Home Renovation", "Property Management", "First-Time Homebuyers"];
  const posts: { slug: string; title: string; cat: string; cover: string; days: number; excerpt: string; content: string; refs: { label: string; url: string }[]; tags: string[]; status?: string; author: string }[] = [
    { slug: "subsale-vs-new-launch-2025", title: "Subsale vs New Launch: What Malaysian Buyers Should Know in 2025", cat: blogCats[1], cover: IMG("keys", 0)!, days: 3, author: "RumahIQ Editorial", tags: ["subsale", "new launch", "buyer guide"], excerpt: "Completed units let you inspect exactly what you are buying — but they demand sharper negotiation and financing discipline. Here is how subsale stacks up against new launches this year.", content: `## Why subsale remains the backbone of Malaysian transactions\n\nThe majority of residential transactions in Malaysia every year are subsale, not developer sales. Buying a completed unit means you can physically inspect the property, negotiate on real condition, and move in or rent it out immediately — no construction risk, no vacancy between vacant possession and keys.\n\n## The case for subsale\n\n- **Inspect before you pay.** You can check water pressure, ceiling leaks, lift maintenance, and neighbours before committing.\n- **Location is settled.** Mature areas like Petaling Jaya, Bangsar or Subang Jaya offer schools, LRT/MRT stations and clinics that new townships may take years to build out.\n- **Negotiable pricing.** Sellers in need of a quick sale, or units needing refurbishment, are frequently listed 5-15% below asking.\n\n## The trade-offs\n\n| Factor | Subsale | New launch |\n| --- | --- | --- |\n| Condition | Inspectable, but wear & tear | New, but unproven quality |\n| Financing | Margin up to 90%, valuation risk | Developer schemes, rebates |\n| Stamp duty | Standard MOT rates | Sometimes absorbed by developer |\n| Timing | 3 months typical SPA | 3-4 years wait |\n\n## Practical checklist before you offer\n\n1. Pull the official transaction record for the project or street (NAPIC/JPPH) and compare asking vs transacted prices.\n2. Verify outstanding maintenance fees and any management disputes with the JMB/MC.\n3. Engage a lawyer early and budget for MOT stamp duty, legal fees and loan agreement costs.\n4. Get the loan pre-approved or at minimum a DSR check before paying earnest deposit (2-3%).\n\nSubsale rewards preparation. Buyers who know transacted prices and total acquisition costs consistently pay fair — not emotional — prices.`, refs: [{ label: "NAPIC Property Market Report", url: "https://napic.jpph.gov.my" }, { label: "LHDN Stamp Duty Rates", url: "https://www.hasil.gov.my" }] },
    { slug: "how-to-read-napic-transaction-data", title: "How to Read NAPIC Transaction Data Before You Make an Offer", cat: blogCats[0], cover: IMG("market", 0)!, days: 6, author: "RumahIQ Editorial", tags: ["napic", "data", "valuation"], excerpt: "Transacted prices — not asking prices — are the ground truth of Malaysian property. Learn how to pull and interpret NAPIC records for your shortlisted property.", content: `## Asking price is marketing. Transacted price is evidence.\n\nEvery listing is an opinion. A transacted price recorded with JPPH is a fact. Before you negotiate any subsale unit, anchor your offer on what similar units actually closed for in the last 6-12 months.\n\n## Where the data lives\n\n- **NAPIC e-Data** — paid per-record transaction extracts with price, date, area, psf.\n- **State JPPH offices** — counter search for specific titles.\n- **Aggregator platforms** — convenient, but always verify against official records.\n\n## What to compare\n\n1. **Same project, same facing/floor band.** A high-floor unit can transact 8-12% above a low-floor unit in the same tower.\n2. **Recency.** Transactions older than 18 months are weak evidence in a moving market.\n3. **PSF vs size.** Small units transact at higher psf; compare within size bands of ±20%.\n\n## A worked example\n\nIf median psf for a Mont Kiara project is RM780 and your target unit is 1,050 sqft, the transacted-value band is roughly RM780k ± condition adjustments. An asking price of RM950k needs strong justification — renovation quality, view, or furnishing — that you can independently verify.\n\n## Red flags in the data\n\n- Long gaps between transactions (thin market — check time-on-market of active listings).\n- A cluster of low prices may indicate distress sales, leasehold expiry concerns, or JMB disputes.\n- Data-entry errors: cross-check psf maths before you trust any single record.`, refs: [{ label: "NAPIC e-Data portal", url: "https://napic.jpph.gov.my/edata" }] },
    { slug: "first-time-homebuyer-roadmap-malaysia", title: "First-Time Homebuyer's Roadmap: From DSR Check to Keys Handover", cat: blogCats[10], cover: IMG("team", 0)!, days: 9, author: "RumahIQ Editorial", tags: ["first time buyer", "guide"], excerpt: "A step-by-step path for Malaysian first-time buyers: affordability, shortlisting, legal checks, financing and the full subsale timeline.", content: `## Step 1 — Know what the bank will lend you\n\nBanks assess **DSR (Debt Service Ratio)**: total monthly commitments divided by gross income. Most Malaysian banks accept up to 65-75% DSR depending on income band. Before viewing any property, compute your realistic instalment using today's effective rates (around 3.8-4.3% p.a. in 2025).\n\n## Step 2 — Budget the true cost of acquisition\n\nA subsale purchase carries:\n\n- MOT stamp duty: 1% up to RM100k, 2% RM100k-500k, 3% RM500k-1m, 4% above RM1m\n- Legal fees (SPA + loan agreement) on Bar Council scales\n- Valuation fee, agency fee (2-3%), moving and renovation\n\n## Step 3 — Shortlist with data, not emotions\n\nFilter by area fundamentals — transit access, schools, rental depth — then by price vs transacted psf. Save your searches and set alerts so you see new listings early.\n\n## Step 4 — View with a checklist\n\nCheck meter boxes (any TNB arrears), ceiling corners for leaks, lift condition in condos, JMB financial health, and talk to neighbours. Saturday mornings are ideal for area feel.\n\n## Step 5 — Offer to OTP\n\nThe earnest deposit (2-3%) accompanies the Offer to Purchase. Keep the OTP validity window (typically 14-21 days) in mind for loan submission.\n\n## Step 6 — Loan and legal\n\nSubmit your loan application to 2-3 banks in parallel. Upon LO, your lawyer runs title searches and prepares the SPA. Typical subsale timeline: SPA signing within 14 days of OTP acceptance, full disbursement and handover in about 3 months.\n\n## Step 7 — Handover\n\nDo a defect walkthrough, meter transfers (TNB, water), and update the JMB owner registry. Keep the SPA, quit rent and assessments receipts — they will matter again when you sell.`, refs: [{ label: "BNM consumer guides on home financing", url: "https://www.bnm.gov.my" }, { label: "Bar Council conveyancing scales", url: "https://www.malaysianbar.org.my" }] },
    { slug: "stamp-duty-legal-fees-malaysia-2025", title: "Stamp Duty & Legal Fees in Malaysia: The 2025 Rates Explained", cat: blogCats[5], cover: IMG("reno", 0)!, days: 13, author: "RumahIQ Editorial", tags: ["stamp duty", "legal fees", "costs"], excerpt: "MOT stamp duty, loan agreement stamp duty and conveyancing fees on the Bar Council scale — the complete cost table for subsale buyers in 2025.", content: `## Stamp duty on the Memorandum of Transfer (MOT)\n\nMalaysia applies a tiered ad valorem duty on the purchase price:\n\n| Price band | Rate |\n| --- | --- |\n| First RM100,000 | 1% |\n| RM100,001-500,000 | 2% |\n| RM500,001-1,000,000 | 3% |\n| Above RM1,000,000 | 4% |\n\n**Example** — RM680,000 property:\n- 1% × 100,000 = RM1,000\n- 2% × 400,000 = RM8,000\n- 3% × 180,000 = RM5,400\n- **Total MOT: RM14,400**\n\nFirst-time homebuyers may qualify for stamp duty exemptions on the first RM500,000 under current budget incentives — confirm eligibility and validity dates with your lawyer or LHDN.\n\n## Loan agreement stamp duty\n\n0.5% of the loan amount. A RM600k loan carries RM3,000 duty.\n\n## Legal fees (Bar Council scale)\n\n| Price band | Fee |\n| --- | --- |\n| First RM500,000 | 1.0% |\n| RM500,001-2,000,000 | 0.8% |\n| RM2,000,001+ | 0.25% |\n\nPlus 6% SST on legal fees, RM50-200 misc charges, and typical disbursements.\n\n## Who pays what\n\nIn subsale practice, **buyer pays MOT + SPA legal fees + loan costs**; seller pays their own SPA legal fees and agent commission (if represented). Real estate agency commission for subsale sales is commonly 2-3%.`, refs: [{ label: "LHDN — Stamp duty on instruments", url: "https://www.hasil.gov.my" }, { label: "Bar Council Malaysia — Fee Order", url: "https://www.malaysianbar.org.my" }] },
    { slug: "fixed-vs-floating-sbr-opr-explained", title: "Fixed vs Floating Home Loan Rates: SBR, OPR and Your Instalment", cat: blogCats[3], cover: IMG("market", 1)!, days: 17, author: "RumahIQ Editorial", tags: ["home loan", "sbr", "opr"], excerpt: "Since 2022 Malaysian home loans price off the Standardised Base Rate (SBR). Here is how SBR, OPR spreads and fixed-rate windows actually move your instalment.", content: `## The stack behind your rate\n\nYour effective rate = **SBR + spread**. The SBR moves with the Overnight Policy Rate (OPR) set by Bank Negara's Monetary Policy Committee. The spread is set by the bank based on your credit profile, loan size and property.\n\n## What happened to rates lately\n\nBNM held the OPR at 3.00% through early 2025, then reduced it 25bps to **2.75% in April 2025**, where it has remained. SBR sits around 2.25-2.50% and bank spreads typically add 1.3-1.8%, producing effective rates of roughly **3.7-4.3% p.a.** for good credit profiles.\n\n## Floating: cheaper most of the time\n\nAlmost all Malaysian home loans float with the SBR. When OPR falls, your instalment or loan tenure shortens (ask for tenure reduction, not instalment reduction, if you want maximum interest savings).\n\n## Fixed: a niche tool\n\nSome Islamic products and short fixed windows (first 2-3 years) give payment certainty. You pay a premium for certainty, and fixed periods convert to floating after expiry.\n\n## Practical guidance\n\n1. Compare offers on **effective rate and total interest**, not teaser first-year rates.\n2. Model a +100bps stress test: can your household absorb a 10-12% instalment increase?\n3. Ask each bank for the **annual effective rest** term — monthly rests are standard.\n4. Refinance maths: savings must beat lock-in penalties + legal/moving costs, usually needing >0.5% rate improvement.`, refs: [{ label: "BNM — Standardised Base Rate", url: "https://www.bnm.gov.my" }, { label: "BNM MPC statements", url: "https://www.bnm.gov.my/monetary-stability/mpc" }] },
    { slug: "rental-yield-klang-valley-condos", title: "Rental Yield in Klang Valley Condos: What the Numbers Say", cat: blogCats[4], cover: IMG("facilities", 0)!, days: 21, author: "RumahIQ Editorial", tags: ["rental yield", "investment"], excerpt: "Gross yields of 3.5-4.5% are typical in Klang Valley condos — but net yield after fees, vacancy and tax is what pays your loan. A field guide to the real numbers.", content: `## The yield stack\n\n**Gross yield** = annual rent ÷ purchase price. **Net yield** deducts management fees, quit rent/assessment, insurance, vacancy and maintenance.\n\nTypical Klang Valley numbers (2025):\n\n| Area | Median psf | Rent psf/mth | Gross yield |\n| --- | --- | --- | --- |\n| Mont Kiara | RM780 | RM2.9 | ~4.5% |\n| KLCC | RM1,120 | RM3.9 | ~4.2% |\n| Cyberjaya | RM380 | RM1.6 | ~5.0% |\n| Cheras | RM435 | RM1.8 | ~5.0% |\n\n## Why net yield is 1.2-1.6% lower\n\nA RM2,800 rent condo with RM320/month fees, RM90 quit rent+assessment, 1 month vacancy per year and RM1,500/year repairs nets roughly RM24,600 on a RM700k purchase — 3.5% net.\n\n## Improving yield\n\n- Buy below transacted psf (subsale negotiation is your biggest lever).\n- Furnish pragmatically — RM15-25k furnishing lifts rent 15-25% in expat belts.\n- Target tenant-dense nodes: college belts, transit stations, tech parks.\n\n## Risk notes\n\nOversupply persists in some corridors — check project occupancy and recent lettings before buying for yield. Yield without occupancy is fiction.`, refs: [{ label: "NAPIC tenancy data", url: "https://napic.jpph.gov.my" }] },
    { slug: "mont-kiara-area-guide", title: "Mont Kiara Area Guide: Condo Living for Families and Expats", cat: blogCats[7], cover: IMG("montkiara", 0)!, days: 26, author: "RumahIQ Editorial", tags: ["mont kiara", "area guide"], excerpt: "International schools, mature facilities and deep rental demand — why Mont Kiara remains Klang Valley's most liquid condo suburb, and where its weak spots are.", content: `## The essentials\n\nMont Kiara sits northwest of central KL, bordered by Sri Hartamas and Dutamas. It grew as an expat condo enclave: 20+ projects, most freehold, built by Sunrise-era developers with large facility decks.\n\n## Who rents here\n\nJapanese, Korean and Western expat families anchored by Garden International School and Mont Kiara International School. Corporate tenancy from nearby office nodes keeps occupancy resilient.\n\n## Subsale snapshot (2025)\n\n- Median asking psf ~RM780; transacted band RM700-880 depending on project and floor.\n- Two-bedroom 1,000-1,200 sqft units form the most liquid segment.\n- Older Sunrise builds (MK Pines, MK 11 etc.) trade at discounts but carry renovation premiums when refurbished.\n\n## Strengths\n\n- Walkable amenities: 1 Mont' Kiara, Solaris, Publika within 2km.\n- Deep rental pool — vacancy risk is lower than outer suburbs.\n- Freehold tenure for most projects.\n\n## Watch-outs\n\n- Some 1990s-2000s towers show ageing: lifts, piping, facade. Inspect maintenance fund and sinking account health.\n- Traffic on Jalan Kiara during school peaks.\n- Rental competition is high — units must be well furnished to let quickly.`, refs: [{ label: "RumahIQ Mont Kiara area page", url: "/areas/mont-kiara" }] },
    { slug: "selling-subsale-pricing-strategy", title: "Selling Your Subsale Unit: A Pricing Strategy That Actually Works", cat: blogCats[2], cover: IMG("keys", 1)!, days: 31, author: "RumahIQ Editorial", tags: ["selling", "pricing"], excerpt: "Overpriced listings linger and die. Here is the pricing ladder, presentation plan and negotiation posture that gets subsale units transacted.", content: `## Price against evidence, not hope\n\nPull the last 6-12 months of transacted prices for your project/area. Position your asking price within 3-7% of the realistic transacted band, adjusting for floor, view, condition and furnishing.\n\n## The first 30 days matter most\n\nListings get maximum portal attention in weeks 1-4. If viewing count is low by week 3, the market is telling you the price is wrong — cut decisively (2-4%), not symbolically.\n\n## Presentation checklist\n\n- Deep clean, repaint in neutrals, fix visible defects.\n- Professional photos in daylight; 12-20 images minimum.\n- Disclose maintenance fees, outstanding balances and renovation history upfront — trust shortens negotiation.\n\n## Negotiation posture\n\n1. Pre-agree your walk-away number before receiving offers.\n2. Use your agent to filter non-qualified buyers (no loan pre-check = weak offer).\n3. Consider rent-to-own or partial furnishing concessions only after price is exhausted.\n\n## Costs to plan for\n\nSeller-side: agent commission (2-3%), own SPA legal fees, loan settlement (settlement fee typically waived but confirm), and capital gains tax if disposed within 3 years of acquisition (30%/20%/15% CGT schedule, 0% after).`, refs: [{ label: "LHDN RPGT (CGT) rates", url: "https://www.hasil.gov.my" }] },
    { slug: "renovation-budget-resale-condos", title: "Renovation Budget Guide for Resale Condos: Where Money Matters", cat: blogCats[8], cover: IMG("reno", 1)!, days: 37, author: "RumahIQ Editorial", tags: ["renovation", "budget"], excerpt: "Kitchen and bathrooms first, floors second, everything else on needs — a practical RM40k-90k renovation framework for Malaysian resale condos.", content: `## Start with the boring wins\n\nResale condos usually need: painting, flooring, kitchen refresh, bathroom resealing, and electrical rewiring for older towers. Structural changes are rare and often not approved by the JMB.\n\n## A realistic RM60k allocation\n\n| Item | Budget |\n| --- | --- |\n| Painting (full unit) | RM4,500 |\n| Vinyl/timber flooring 1,000 sqft | RM9,000 |\n| Kitchen cabinets + countertop | RM18,000 |\n| 2 bathrooms refresh | RM8,000 |\n| Electrical points + lighting | RM4,500 |\n| Built-in wardrobes (3) | RM12,000 |\n| Curtains + misc | RM4,000 |\n\n## JMB rules you must respect\n\nMost management bodies restrict renovation hours (typically 9am-5pm weekdays), forbid hacking of structural walls, and require deposits. Get written approval before starting.\n\n## What adds value\n\nKitchens and bathrooms carry the highest appraisal weight. Over-personalised design narrows your resale pool — neutral, bright and clean wins.`, refs: [{ label: "Strata Management Act essentials", url: "https://www.kpkt.gov.my" }] },
    { slug: "condo-maintenance-fees-what-they-cover", title: "Condo Maintenance Fees: What They Really Cover (and Red Flags)", cat: blogCats[6], cover: IMG("condo_int", 0)!, days: 44, author: "RumahIQ Editorial", tags: ["maintenance fees", "jmb"], excerpt: "RM0.25 or RM0.80 per sqft — the fee explains the facilities you get and the financial health you inherit. How to read a JMB budget before buying.", content: `## What the fee funds\n\nSecurity and guards, common area cleaning, lift maintenance contracts, pool and gym upkeep, landscaping, pest control, sinking fund contributions, and building insurance.\n\n## Typical Klang Valley bands (2025)\n\n| Segment | Fee psf/month |\n| --- | --- |\n| Value apartments | RM0.18-0.28 |\n| Mainstream condos | RM0.25-0.45 |\n| Premium/integrated | RM0.50-0.80 |\n\n## Red flags when buying subsale\n\n1. **Arrears.** Ask for the seller's account statement; arrears transfer to the new owner at handover.\n2. **Thin sinking fund.** Facade works and lift replacements hit owners via special levies.\n3. **High arrears ratio building-wide** (>25%) — signals governance trouble.\n4. **Fee too low for the facilities** — deferred maintenance is coming.\n\n## Questions to ask the JMB/MC\n\n- Last audited accounts and arrears ratio?\n- Any special levy in the last 3 years or planned?\n- Lift modernisation age and contract status?\n\nHealthy fee accounts are invisible in daily life; unhealthy ones dominate it.`, refs: [{ label: "KPKT strata resources", url: "https://www.kpkt.gov.my" }] },
    { slug: "klcc-subsale-market-watch-q4-2025", title: "KLCC Subsale Market Watch Q4 2025 (Draft in Review)", cat: blogCats[0], cover: IMG("klcc", 0)!, days: 1, author: "RumahIQ Research Desk", tags: ["klcc", "market watch"], excerpt: "Quarterly watch on KLCC subsale pricing bands, rental absorption and the units that moved. Machine-drafted, under editorial review.", content: `## Scope\n\nThis quarterly watch aggregates sample transaction data and listing movements across the KLCC precinct for Q4 2025.\n\n## Preliminary observations\n\n- Median asking psf holding near RM1,100-1,150.\n- High-floor park-facing units continue to command premiums.\n- Investor-grade 1-2 bedroom stock remains the most active segment.\n\n*This draft is generated by the RumahIQ research pipeline and is pending editorial review.*`, refs: [{ label: "NAPIC quarterly reports", url: "https://napic.jpph.gov.my" }], status: "IN_REVIEW" },
    { slug: "johor-corridor-2026-outlook", title: "Johor-Singapore Corridor: Early Notes for a 2026 Outlook (Draft)", cat: blogCats[0], cover: IMG("team", 1)!, days: 1, author: "RumahIQ Research Desk", tags: ["johor", "outlook"], excerpt: "Work-in-progress research notes on RTS-linked demand, rental depth and pricing bands in the JB corridor ahead of 2026.", content: `## Status\n\nDraft under research. RTS link construction milestones, cross-border commuter patterns and Medini pricing bands are being compiled from public sources.\n\n*This draft is generated by the RumahIQ research pipeline.*`, refs: [], status: "DRAFT" },
  ];
  const postRows: Record<string, string> = {};
  for (let i = 0; i < posts.length; i++) {
    const p = posts[i];
    const status = p.status || "PUBLISHED";
    const words = p.content.split(/\s+/).length;
    const row = await db.blogPost.create({
      data: {
        slug: p.slug, title: p.title, excerpt: p.excerpt, content: p.content, cover: p.cover,
        category: p.cat, tags: JSON.stringify(p.tags), author: p.author,
        status, scheduledAt: status === "SCHEDULED" ? daysAhead(3) : null,
        version: 1, seoTitle: `${p.title} | RumahIQ`, seoDescription: p.excerpt.slice(0, 155),
        readingMinutes: Math.max(3, Math.round(words / 200)), references: JSON.stringify(p.refs),
        relatedAreas: JSON.stringify(p.slug.includes("mont-kiara") ? ["mont-kiara"] : p.slug.includes("klcc") ? ["klcc"] : []),
        views: Math.floor(between(120, 3400)),
        publishedAt: status === "PUBLISHED" ? daysAgo(p.days) : null,
        createdAt: daysAgo(p.days), updatedAt: daysAgo(Math.max(0, p.days - 1)),
      },
    });
    postRows[p.slug] = row.id;
    await db.articleVersion.create({ data: { postId: row.id, version: 1, title: p.title, content: p.content, editedBy: p.author, createdAt: daysAgo(p.days) } });
  }

  // ================= NEWS =================
  const news: { slug: string; title: string; pub: string; url: string; cat: string; days: number; summary: string; ai?: boolean; areas?: string[]; cats?: string[]; status?: string }[] = [
    { slug: "bnm-holds-opr-2-75-nov-2025", title: "BNM maintains OPR at 2.75% as inflation stays contained", pub: "Bank Negara Malaysia / Bernama", url: "https://www.bnm.gov.my/monetary-stability/mpc", cat: "FINANCING", days: 4, summary: "The Monetary Policy Committee kept the Overnight Policy Rate at 2.75%, citing contained inflation and steady growth. Variable-rate home loans, priced off SBR, see no change to effective rates following the decision.", ai: true, cats: ["CONDOMINIUM", "TERRACE"] },
    { slug: "napic-h1-2025-residential-review", title: "NAPIC: residential transactions volume up in H1 2025 as prices moderate", pub: "The Edge Malaysia", url: "https://theedgemalaysia.com/property", cat: "MARKET", days: 9, summary: "Official H1 2025 data shows resilient transaction volumes with median price growth moderating in major urban centres. Selangor and KL remain the deepest subsale markets.", ai: true, areas: ["klcc", "mont-kiara", "petaling-jaya"] },
    { slug: "stamp-duty-exemption-extension-buyers", title: "First-time buyer stamp duty relief continues for homes under RM500,000", pub: "Ministry of Finance / NST", url: "https://www.nst.com.my/business", cat: "POLICY", days: 13, summary: "Stamp duty exemptions for first residential purchases below RM500,000 continue, easing entry costs for first-time buyers in the subsale market.", areas: ["shah-alam", "kajang", "puchong"] },
    { slug: "opr-cut-april-2025-2-75", title: "BNM cuts OPR 25bps to 2.75% in first easing since 2023", pub: "The Edge Malaysia", url: "https://theedgemalaysia.com/property", cat: "FINANCING", days: 229, summary: "Bank Negara reduced the policy rate to 2.75% in April 2025, lowering effective lending rates across floating home loans within weeks as spreads reprice.", ai: true },
    { slug: "mrt3-circle-line-progress", title: "MRT3 Circle Line alignment confirmed with six interchange stations in mature suburbs", pub: "The Star", url: "https://www.thestar.com.my/business/property", cat: "INFRASTRUCTURE", days: 30, summary: "The approved Circle Line alignment adds stations across mature Klang Valley neighbourhoods, with interchange points expected to support transit-adjacent subsale demand.", ai: true, areas: ["mont-kiara", "ampang", "old-klang-road"], cats: ["CONDOMINIUM", "TOWNHOUSE"] },
    { slug: "kl-affordable-housing-guidelines-update", title: "KL City Plan updates tighten affordable housing quotas for new approvals", pub: "Bernama", url: "https://www.bernama.com/en/economy/", cat: "POLICY", days: 47, summary: "Updated KL planning guidelines reinforce affordable housing quotas for new residential approvals, shaping future supply mix in the capital.", },
    { slug: "rental-market-klang-valley-2025", title: "Klang Valley rental market steady as expat and student demand holds", pub: "Malay Mail", url: "https://www.malaymail.com/news/malaysia", cat: "MARKET", days: 58, summary: "Rental absorption in key corridors — Mont Kiara, Bangsar South, Subang Jaya and Setapak's student belt — remains steady with landlords preferring furnished units.", ai: true, areas: ["mont-kiara", "bangsar", "subang-jaya", "setapak"] },
    { slug: "strata-management-arrears-focus", title: "KPKT steps up engagement on strata arrears and JMB governance", pub: "KPKT / Bernama", url: "https://www.kpkt.gov.my", cat: "LEGAL", days: 70, summary: "Authorities intensify engagement with JMBs on arrears recovery and financial disclosure, a direct relevance check for subsale condo buyers.", },
    { slug: "cyberjaya-tech-tenant-demand", title: "Cyberjaya tech expansion sustains rental demand for serviced residences", pub: "The Star", url: "https://www.thestar.com.my/business/property", cat: "INDUSTRY", days: 84, summary: "Continued tech park leasing in Cyberjaya underpins rental demand for compact serviced units, though oversupply keeps rents competitive.", ai: true, areas: ["cyberjaya"], cats: ["SERVICED_RESIDENCE"] },
    { slug: "mortgage-competition-2025-rates-tighten", title: "Mortgage competition tightens as banks court prime borrowers with sub-4% packages", pub: "The Edge Malaysia", url: "https://theedgemalaysia.com/property", cat: "FINANCING", days: 100, summary: "Effective home loan rates for prime profiles cluster around 3.7-4.0% following the 2025 easing cycle, with Islamic packages increasingly prominent in marketing.", ai: true },
    { slug: "new-transit-oriented-housing-klang-valley", title: "New transit-oriented housing guidelines push density near stations", pub: "NST", url: "https://www.nst.com.my/business", cat: "POLICY", days: 120, summary: "Updated TOD guidelines encourage higher density within 400m of rail stations across Klang Valley, shaping long-term value near transit nodes.", areas: ["klcc", "petaling-jaya", "cheras"] },
    { slug: "aged-condo-refurbishment-grants-review", title: "Review underway on support schemes for ageing high-rise refurbishment", pub: "Bernama", url: "https://www.bernama.com/en/economy/", cat: "INDUSTRY", days: 150, summary: "Policy review considers support mechanisms for lift and facade refurbishment in ageing strata buildings — a cost line relevant to older subsale purchases.", status: "PENDING" },
    { slug: "selangor-home-ownership-campaign-2026", title: "Selangor announces 2026 home ownership campaign calendar (pending verification)", pub: "Selangor State Government", url: "https://www.selangor.gov.my", cat: "POLICY", days: 1, summary: "Draft notice of the state's 2026 home ownership campaign calendar including RTO participation windows. Awaiting verification against official releases.", ai: true, status: "PENDING" },
  ];
  for (const n of news) {
    await db.newsArticle.create({
      data: {
        slug: n.slug, title: n.title, summary: n.summary,
        content: `**Source attribution.** This entry summarises publicly reported information. Read the original report at the publisher link. AI-generated summary: ${n.ai ? "yes" : "no"}.`,
        publisher: n.pub, sourceUrl: n.url, cover: IMG(n.cat === "FINANCING" ? "market" : n.cat === "INFRASTRUCTURE" ? "klcc" : "keys", 1),
        category: n.cat, aiSummary: !!n.ai,
        relatedAreas: JSON.stringify(n.areas || []), relatedCategories: JSON.stringify(n.cats || []),
        status: n.status || "PUBLISHED", publishedAt: daysAgo(n.days),
        verifiedAt: n.status === "PENDING" ? null : daysAgo(Math.max(0, n.days - 1)),
        createdAt: daysAgo(n.days), updatedAt: daysAgo(Math.max(0, n.days - 1)),
      },
    });
  }

  // ================= AI AGENTS =================
  const agentDefs = [
    { key: "orchestrator", name: "Orchestrator", type: "ORCHESTRATION", desc: "Assigns tasks to specialised agents, manages execution order, retries and approval routing." },
    { key: "property_data", name: "Property Data Agent", type: "RESEARCH", desc: "Collects and normalises property listing data from permitted sources. Portal crawling requires licensed feeds." },
    { key: "news_research", name: "News Research Agent", type: "RESEARCH", desc: "Monitors Malaysian property news via web search and drafts attributed summary entries for review." },
    { key: "market_research", name: "Market Research Agent", type: "RESEARCH", desc: "Analyses transaction and market statistics; drafts market statistic updates and banking rate checks." },
    { key: "blog_writer", name: "Blog Writer Agent", type: "CONTENT", desc: "Researches topics and drafts long-form articles with references for editorial review." },
    { key: "seo_optimizer", name: "SEO Agent", type: "CONTENT", desc: "Optimises draft SEO titles, descriptions and internal linking suggestions." },
    { key: "geo_aeo", name: "GEO/AEO Agent", type: "CONTENT", desc: "Improves content structure for generative and answer engines (FAQ blocks, citations)." },
    { key: "fact_checker", name: "Fact-Checking Agent", type: "QUALITY", desc: "Verifies claims, sources and dates on drafts before approval; flags unsupported statements." },
    { key: "content_editor", name: "Content Editor Agent", type: "QUALITY", desc: "Reviews and improves drafted articles for clarity, structure and house style." },
    { key: "publisher", name: "Publishing Agent", type: "PUBLISHING", desc: "Publishes approved content on schedule; prevents duplicate publication." },
    { key: "monitoring", name: "Monitoring Agent", type: "MONITORING", desc: "Monitors research sources for reachability and data freshness; raises failure alerts." },
  ];
  for (const a of agentDefs) {
    await db.aiAgent.create({
      data: {
        key: a.key, name: a.name, type: a.type, description: a.desc,
        instructions: `You are the ${a.name} of the RumahIQ Malaysian property research platform. Work only with verifiable public sources. Always include source attribution. Never fabricate statistics.`,
        model: "glm-4.6", status: "IDLE",
        runCount: a.key === "news_research" ? 14 : a.key === "monitoring" ? 8 : a.key === "orchestrator" ? 22 : 4,
        successCount: a.key === "news_research" ? 13 : a.key === "monitoring" ? 8 : a.key === "orchestrator" ? 21 : 4,
        lastRunAt: ["news_research", "monitoring", "orchestrator", "market_research"].includes(a.key) ? daysAgo(1) : daysAgo(5),
        costUsd: a.key === "news_research" ? 0.84 : 0.12, tokensUsed: a.key === "news_research" ? 41200 : 5800,
      },
    });
  }

  // ================= SOURCES =================
  const sources = [
    { name: "NAPIC / JPPH", type: "GOVERNMENT", url: "https://napic.jpph.gov.my", method: "API", level: "PUBLIC", notes: "Official property transaction portal. Licensed e-Data extracts used for market statistics.", reliability: 99, recs: 4820, sync: 3 },
    { name: "Department of Statistics Malaysia", type: "GOVERNMENT", url: "https://www.dosm.gov.my", method: "API", level: "PUBLIC", notes: "Population and housing census context.", reliability: 98, recs: 320, sync: 14 },
    { name: "Bank Negara Malaysia", type: "GOVERNMENT", url: "https://www.bnm.gov.my", method: "API", level: "PUBLIC", notes: "OPR/SBR decisions and monetary policy statements.", reliability: 99, recs: 96, sync: 2 },
    { name: "KPKT (Ministry of Housing)", type: "GOVERNMENT", url: "https://www.kpkt.gov.my", method: "CRAWL", level: "PUBLIC", notes: "Housing policy announcements and strata guidance.", reliability: 96, recs: 145, sync: 5 },
    { name: "iProperty Malaysia", type: "PORTAL", url: "https://www.iproperty.com.my", method: "MANUAL", level: "RESTRICTED", notes: "Listing trends research target only. Automated access requires a data agreement — not crawled.", reliability: 85, recs: 0, sync: null },
    { name: "PropertyGuru Malaysia", type: "PORTAL", url: "https://www.propertyguru.com.my", method: "MANUAL", level: "RESTRICTED", notes: "Listing trends research target only. Automated access requires a data agreement — not crawled.", reliability: 85, recs: 0, sync: null },
    { name: "The Edge Malaysia Property", type: "NEWS", url: "https://theedgemalaysia.com/property", method: "RSS", level: "PUBLIC", notes: "Property market reporting.", reliability: 94, recs: 1240, sync: 1 },
    { name: "Bernama Economy", type: "NEWS", url: "https://www.bernama.com/en/economy/", method: "RSS", level: "PUBLIC", notes: "National news agency; policy and market announcements.", reliability: 96, recs: 2210, sync: 1 },
    { name: "NST Business", type: "NEWS", url: "https://www.nst.com.my/business", method: "RSS", level: "PUBLIC", notes: "Business and property coverage.", reliability: 92, recs: 980, sync: 1 },
    { name: "The Star Property", type: "NEWS", url: "https://www.thestar.com.my/business/property", method: "RSS", level: "PUBLIC", notes: "Property section reporting.", reliability: 93, recs: 1520, sync: 1 },
    { name: "Malay Mail", type: "NEWS", url: "https://www.malaymail.com/news/malaysia", method: "RSS", level: "PUBLIC", notes: "General and housing coverage.", reliability: 91, recs: 760, sync: 2 },
    { name: "BRICKZ.my", type: "PORTAL", url: "https://brickz.my", method: "MANUAL", level: "LICENSED", notes: "Licensed transaction database; subscription required for bulk access.", reliability: 90, recs: 0, sync: null },
  ];
  for (const s of sources) {
    await db.researchSource.create({
      data: { name: s.name, type: s.type, url: s.url, method: s.method, accessLevel: s.level, status: "ACTIVE", notes: s.notes, reliability: s.reliability, recordsCollected: s.recs, lastCheckedAt: daysAgo(s.sync ?? 2), lastSyncAt: s.sync ? daysAgo(s.sync) : null },
    });
  }

  // ================= WORKFLOWS =================
  const workflows = [
    { name: "Malaysian Property News Research", desc: "Searches Malaysian property news sources and drafts attributed summary entries for approval.", trigger: "SCHEDULE", interval: 120, steps: [{ agentKey: "news_research", params: { maxItems: 3 } }, { agentKey: "fact_checker", params: {} }], sources: ["The Edge Malaysia Property", "Bernama Economy", "NST Business", "The Star Property"], last: 4 },
    { name: "Banking Rate Monitoring", desc: "Checks bank home-loan product pages and drafts indicative rate updates for verification.", trigger: "SCHEDULE", interval: 1440, steps: [{ agentKey: "market_research", params: { topic: "banking_rates" } }, { agentKey: "fact_checker", params: {} }], sources: ["Bank Negara Malaysia", "NAPIC / JPPH"], last: 20 },
    { name: "Property Portal Listing Monitoring", desc: "Reviews listing trends. Requires licensed portal data agreements — runs in advisory mode only.", trigger: "SCHEDULE", interval: 360, steps: [{ agentKey: "property_data", params: {} }], sources: ["iProperty Malaysia", "PropertyGuru Malaysia"], last: null },
    { name: "NAPIC Market Data Update", desc: "Drafts monthly market statistic updates from official releases for approval.", trigger: "SCHEDULE", interval: 10080, steps: [{ agentKey: "market_research", params: { topic: "napic_release" } }], sources: ["NAPIC / JPPH", "Department of Statistics Malaysia"], last: 40 },
    { name: "Property Market Research Weekly", desc: "Weekly market research digest feeding the blog pipeline.", trigger: "SCHEDULE", interval: 10080, steps: [{ agentKey: "market_research", params: { topic: "weekly_digest" } }, { agentKey: "blog_writer", params: {} }], sources: ["The Edge Malaysia Property", "The Star Property"], last: 100 },
    { name: "Blog Research & Draft", desc: "Identifies topics from news flow and drafts one article for editorial review.", trigger: "SCHEDULE", interval: 1440, steps: [{ agentKey: "blog_writer", params: { topics: ["market", "financing"] } }], sources: ["Bernama Economy", "Malay Mail"], last: null },
    { name: "Blog Article Review & Publish", desc: "Editorial pass on drafts: editing, SEO metadata, then publisher hand-off for approved pieces.", trigger: "MANUAL", interval: null, steps: [{ agentKey: "content_editor", params: {} }, { agentKey: "seo_optimizer", params: {} }, { agentKey: "publisher", params: {} }], sources: [], last: null },
    { name: "SEO & Source Health Check", desc: "Weekly crawl of research sources for reachability; internal link and metadata audit.", trigger: "SCHEDULE", interval: 10080, steps: [{ agentKey: "monitoring", params: {} }, { agentKey: "seo_optimizer", params: { scope: "health" } }], sources: ["NAPIC / JPPH", "Bank Negara Malaysia", "KPKT (Ministry of Housing)"], last: 130 },
  ];
  for (const w of workflows) {
    await db.workflow.create({
      data: {
        name: w.name, description: w.desc, trigger: w.trigger, intervalMinutes: w.interval,
        status: "ACTIVE", requireApproval: true, timeoutMinutes: 10, maxRetries: 1,
        steps: JSON.stringify(w.steps), sourceNames: JSON.stringify(w.sources),
        lastRunAt: w.last ? daysAgo(w.last / 24) : null,
        nextRunAt: w.trigger === "SCHEDULE" && w.last ? new Date(Date.now() + w.interval * 60000 - (w.last * 3600000) % (w.interval * 60000)) : (w.trigger === "SCHEDULE" ? new Date(Date.now() + 30 * 60000) : null),
      },
    });
  }

  // ================= APPROVALS =================
  const pendProps = await db.property.findMany({ where: { status: "PENDING" } });
  for (const p of pendProps) {
    await db.approval.create({
      data: { type: "PROPERTY", refId: p.id, title: p.title, summary: `Agent-submitted listing in ${p.city}. Asking RM${p.price.toLocaleString("en-MY")}. Verification: ${p.verification}.`, submittedBy: "property_data", source: "AI_AGENT", status: "PENDING", requestedAt: daysAgo(1) },
    });
  }
  const pendNews = await db.newsArticle.findMany({ where: { status: "PENDING" } });
  for (const n of pendNews) {
    await db.approval.create({
      data: { type: "NEWS", refId: n.id, title: n.title, summary: n.summary.slice(0, 200), submittedBy: "news_research", source: "AI_AGENT", status: "PENDING", requestedAt: daysAgo(1) },
    });
  }
  const reviewPost = await db.blogPost.findFirst({ where: { status: "IN_REVIEW" } });
  if (reviewPost) {
    await db.approval.create({ data: { type: "BLOG", refId: reviewPost.id, title: reviewPost.title, summary: "Draft article awaiting editorial approval before publishing.", submittedBy: "blog_writer", source: "AI_AGENT", status: "PENDING", requestedAt: daysAgo(1) } });
  }
  await db.approval.create({ data: { type: "MARKET_DATA", refId: "sample-batch-2025-10", title: "October 2025 market statistics batch", summary: "Draft monthly statistic update derived from NAPIC H1 2025 release commentary.", submittedBy: "market_research", source: "AI_AGENT", status: "PENDING", requestedAt: daysAgo(2) } });
  await db.approval.create({ data: { type: "NEWS", refId: "resolved-news-001", title: "OPR hold coverage (September MPC)", summary: "Approved and published following verification.", submittedBy: "news_research", source: "AI_AGENT", status: "APPROVED", notes: "Verified against BNM statement.", requestedAt: daysAgo(20), resolvedAt: daysAgo(19), resolvedBy: admin.name } });
  await db.approval.create({ data: { type: "PROPERTY", refId: "resolved-prop-001", title: "Setia Sky Residences park-facing unit", summary: "Agent listing approved with verified particulars.", submittedBy: "property_data", source: "ADMIN", status: "APPROVED", notes: "Documents checked by admin.", requestedAt: daysAgo(12), resolvedAt: daysAgo(11), resolvedBy: admin.name } });

  // ================= SYSTEM LOGS =================
  const logs: [string, string, string, string][] = [
    ["AUDIT", "auth", "login", "Admin logged in from 10.20.1.15"],
    ["INFO", "scheduler", "tick", "Workflow due check completed — no due workflows"],
    ["INFO", "news_research", "run", "News Research run completed: 2 summary drafts created, queued for approval"],
    ["INFO", "market_research", "run", "Banking rate check completed: no changes detected across 10 banks"],
    ["WARN", "property_data", "run", "Portal listing crawl skipped — no licensed data agreement configured"],
    ["INFO", "monitoring", "run", "Source health check: 10/12 sources reachable, BRICKZ.my requires subscription"],
    ["ERROR", "api", "request", "GET /api/properties?page=0 returned 500 (invalid page param) — fixed by validation"],
    ["AUDIT", "admin", "update", "Property PRP-1023 asking price updated RM615,000 -> RM598,000"],
    ["INFO", "publisher", "run", "Published approved article: fixed-vs-floating-sbr-opr-explained"],
    ["INFO", "scheduler", "tick", "Malaysian Property News Research executed on schedule (every 2 hours)"],
    ["WARN", "fact_checker", "run", "1 unsupported claim flagged in draft johor-corridor-2026-outlook"],
    ["AUDIT", "auth", "login", "Agent sarah.lim@rumahiq.my logged in"],
    ["INFO", "seo_optimizer", "run", "SEO metadata refreshed for 3 published articles"],
    ["ERROR", "news_research", "run", "Upstream search timeout on attempt 1 — retried successfully"],
    ["INFO", "api", "request", "Inquiry received: viewing request for Sunway Velocity Two unit"],
    ["AUDIT", "admin", "approve", "Approval APR-004 approved: October 2025 market statistics batch"],
    ["INFO", "scheduler", "tick", "Workflow due check completed — 1 workflow due (Banking Rate Monitoring)"],
    ["WARN", "monitoring", "run", "iProperty Malaysia source blocked by robots policy — research target only"],
    ["INFO", "blog_writer", "run", "Draft created: klcc-subsale-market-watch-q4-2025 (IN_REVIEW)"],
    ["AUDIT", "auth", "register", "New user registration: nurul.huda personal account"],
    ["INFO", "orchestrator", "run", "Orchestrator assigned 3 tasks across agents (news, fact-check, monitoring)"],
    ["WARN", "api", "request", "Rate limit triggered on /api/properties (burst 30/min) — served 429"],
    ["INFO", "geo_aeo", "run", "FAQ schema blocks generated for 2 area guides"],
    ["AUDIT", "admin", "update", "Bank product rates verified for Maybank and CIMB (indicative)"],
    ["INFO", "scheduler", "tick", "NAPIC Market Data Update queued for next weekly window"],
    ["ERROR", "publisher", "run", "Publish blocked — duplicate slug detected (expected behaviour, deduplicated)"],
    ["INFO", "fact_checker", "run", "Stamp duty article verified against LHDN published rates"],
    ["AUDIT", "admin", "login", "Admin session renewed"],
  ];
  for (let i = 0; i < logs.length; i++) {
    const [level, source, action, message] = logs[i];
    await db.systemLog.create({ data: { level, source, action, message, meta: JSON.stringify({ host: "app-01" }), createdAt: daysAgo((i % 7) + 0.1 * (i % 5) + 0.05) } });
  }

  // ================= SETTINGS =================
  const settings: [string, string, string, string][] = [
    ["siteName", "RumahIQ", "general", "Site name"],
    ["tagline", "Malaysian Subsale Property Intelligence", "general", "Tagline"],
    ["contactEmail", "hello@rumahiq.my", "general", "Contact email"],
    ["contactPhone", "+603-2711 8888", "general", "Contact phone"],
    ["officeAddress", "Level 20, Menara Ativo, Jalan Kia Peng, 50450 Kuala Lumpur", "general", "Office address"],
    ["currency", "MYR", "general", "Currency"],
    ["heroImage", IMG("hero", 0) || "", "general", "Homepage hero image"],
    ["heroImageSecondary", IMG("hero", 1) || "", "general", "Secondary hero image"],
    ["aiAutoPublish", "false", "ai", "Auto-publish AI content without approval"],
    ["approvalPolicy", "ALL_AI_CONTENT", "ai", "Approval policy"],
    ["aiProvider", "builtin-zai", "ai", "AI provider"],
    ["aiApiKey", "", "ai", "AI provider API key"],
    ["aiBaseUrl", "", "ai", "AI provider base URL"],
    ["aiModel", "", "ai", "AI model"],
    ["aiNetworkAccess", "false", "ai", "AI network access"],
    ["aiModelsCache", "{\"syncedAt\":null,\"source\":null,\"models\":[]}", "ai", "AI models cache"],
    ["aiCustomFlavor", "openai", "ai", "AI custom provider protocol"],
    ["listingExpiryDays", "90", "listings", "Listing expiry (days)"],
    ["featuredSlots", "8", "listings", "Featured listing slots"],
    ["dataDisclaimer", "Transaction records and market statistics shown are seeded sample data for demonstration. Connect NAPIC/JPPH sources in Admin to work with live data.", "data", "Data disclaimer"],
    ["mapProvider", "openfreemap-positron", "maps", "Map tiles provider"],
    ["mapProviderApiKey", "", "maps", "Map provider API key"],
    ["mapCustomStyleUrl", "", "maps", "Custom MapLibre style URL"],
    ["footerNote", "RumahIQ is an independent property intelligence platform. Verify all listing particulars with agents and official sources.", "general", "Footer note"],
  ];
  for (const [key, value, group, label] of settings) {
    await db.setting.create({ data: { key, value, group, label } });
  }

  // ================= DEMO USER SAVES =================
  await db.savedProperty.createMany({
    data: [
      { userId: demoUser.id, propertyId: propIds[0].id, note: "Shortlist — check MRTA quote" },
      { userId: demoUser.id, propertyId: propIds[7].id, note: "Compare psf with Horizon transacted band" },
      { userId: demoUser.id, propertyId: propIds[12].id },
    ],
  });
  await db.savedArea.create({ data: { userId: demoUser.id, areaId: areaRows["mont-kiara"].id } });
  await db.savedSearch.createMany({
    data: [
      { userId: demoUser.id, name: "Mont Kiara condos 3BR under RM900k", query: JSON.stringify({ q: "", area: "mont-kiara", type: "CONDOMINIUM", maxPrice: 900000, beds: "3", listingType: "SALE" }), alertsEnabled: true },
      { userId: demoUser.id, name: "Freehold terraces PJ under RM1.2m", query: JSON.stringify({ q: "", state: "Selangor", type: "TERRACE", maxPrice: 1200000, tenure: "FREEHOLD", listingType: "SALE" }), alertsEnabled: false },
    ],
  });
  await db.priceAlert.createMany({
    data: [
      { userId: demoUser.id, propertyId: propIds[0].id, targetPrice: 2000000, condition: "BELOW", active: true },
      { userId: demoUser.id, areaId: areaRows["mont-kiara"].id, targetPrice: 700000, condition: "BELOW", active: true },
    ],
  });

  // contact/viewing inquiries
  // property→agent mapping is needed to route enquiries to agent inboxes
  const propAgentId = new Map(
    Object.values(propIds).map((p) => [p.id, p.agentId] as const)
  );
  const inquiryRows = [
    { type: "VIEWING", name: "Chong Mei Ling", email: "meiling.chong@example.com", phone: "+6012-555 0193", message: "Interested to view the Velocity Two unit this weekend. Available Saturday morning?", propertyId: propIds[21].id, status: "NEW", createdAt: daysAgo(2) },
    { type: "GENERAL", name: "Ravi Kumar", email: "ravi.kumar@example.com", phone: "+6019-333 7721", message: "What are the total acquisition costs for a RM850,000 condo including stamp duty and legal fees?", status: "NEW", createdAt: daysAgo(5) },
    { type: "AGENT_CONTACT", name: "Lim Chee Keong", email: "ck.lim@example.com", message: "Seller enquiry — I have a Bangsar terrace to list. Please arrange agent contact.", status: "IN_PROGRESS", createdAt: daysAgo(9) },
  ];
  const createdInquiries = await Promise.all(
    inquiryRows.map((row) =>
      db.inquiry.create({
        data: {
          ...row,
          agentId: row.propertyId ? (propAgentId.get(row.propertyId) ?? null) : null,
          messages: {
            create: { authorRole: "GUEST", authorName: row.name, body: row.message, createdAt: row.createdAt },
          },
        },
      })
    )
  );

  // agent reply on the routed viewing inquiry (communication record)
  const routedViewing = createdInquiries[0];
  if (routedViewing.agentId) {
    const agentUser = agents.find((a) => a.id === routedViewing.agentId);
    if (agentUser) {
      await db.inquiryMessage.create({
        data: { inquiryId: routedViewing.id, authorId: agentUser.id, authorRole: "AGENT", authorName: agentUser.name, body: "Saturday 10am works. Meet at the lobby — I will bring the floor plan and recent transaction comparables.", createdAt: daysAgo(1) },
      });
      await db.inquiry.update({ where: { id: routedViewing.id }, data: { status: "IN_PROGRESS" } });
    }
  }

  // viewing appointments on agent listings
  await db.appointment.createMany({
    data: [
      { propertyId: propIds[21].id, agentId: propAgentId.get(propIds[21].id)!, userId: demoUser.id, name: demoUser.name, email: demoUser.email, phone: demoUser.phone, preferredAt: daysFromNow(3, 10), note: "Preferring a morning slot before work.", status: "SCHEDULED", responseNote: "Confirmed — meet at the condo lobby.", respondedAt: daysAgo(1), createdAt: daysAgo(2) },
      { propertyId: propIds[24].id, agentId: propAgentId.get(propIds[24].id)!, name: "Devika Ananth", email: "devika.ananth@example.com", phone: "+6016-448 2210", preferredAt: daysFromNow(5, 15), note: "Second viewing, comparing with a unit in the same area.", status: "REQUESTED", createdAt: daysAgo(1) },
      { propertyId: propIds[4].id, agentId: propAgentId.get(propIds[4].id)!, userId: demoUser.id, name: demoUser.name, email: demoUser.email, phone: demoUser.phone, preferredAt: daysFromNow(-2, 11), status: "COMPLETED", responseNote: "Viewed the unit — client considering offer.", respondedAt: daysAgo(2), createdAt: daysAgo(4) },
    ],
  });

  // in-portal notifications
  await db.notification.createMany({
    data: [
      { userId: agents[0].id, type: "ENQUIRY", title: "New enquiry received", body: "Chong Mei Ling: Interested to view the Velocity Two unit this weekend…", link: "/agent/enquiries", createdAt: daysAgo(2) },
      { userId: agents[0].id, type: "APPOINTMENT", title: "New viewing request", body: `${demoUser.name} requested a viewing.`, link: "/agent/appointments", createdAt: daysAgo(2) },
      { userId: demoUser.id, type: "APPOINTMENT", title: "Viewing confirmed", body: "Confirmed — meet at the condo lobby.", link: "/account/viewings", createdAt: daysAgo(1) },
      { userId: demoUser.id, type: "ENQUIRY", title: "Reply to your enquiry", body: "The agent replied to your viewing enquiry.", link: "/account/enquiries", createdAt: daysAgo(1) },
      { userId: admin.id, type: "ACCOUNT", title: "New agent application", body: "Hafiz Rahman (Propnasional Realty) applied for an agent account.", link: "/admin/agents", createdAt: daysAgo(1) },
      { userId: admin.id, type: "LISTING", title: "Listings awaiting review", body: "Agent-submitted listings are pending moderation.", link: "/admin/properties", createdAt: daysAgo(1) },
    ],
  });

  const counts = {
    users: await db.user.count(), areas: await db.area.count(), projects: await db.project.count(),
    properties: await db.property.count(), transactions: await db.transaction.count(),
    marketStats: await db.marketStatistic.count(), blogs: await db.blogPost.count(),
    news: await db.newsArticle.count(), banks: await db.bank.count(), products: await db.loanProduct.count(),
    agents: await db.aiAgent.count(), sources: await db.researchSource.count(),
    workflows: await db.workflow.count(), approvals: await db.approval.count(), logs: await db.systemLog.count(),
  };

  // ================= AI feature settings + welcome credits =================
  // Credit rows (welcome grant per account + feature defaults) — keep inline
  // (seed runs outside the Next.js module resolution, so avoid @/ imports).
  const featureSettings: { key: string; value: string; group: string; label: string }[] = [
    { key: "creditsEnabled", value: "true", group: "credits", label: "Credit system enabled" },
    { key: "creditsWelcomeGrantSen", value: "500", group: "credits", label: "Welcome grant (sen)" },
    { key: "creditsUsdToMyrRate", value: "4.70", group: "credits", label: "USD→MYR rate for usage billing" },
    { key: "creditsExemptRoles", value: "ADMIN", group: "credits", label: "Roles exempt from deduction (comma separated)" },
    { key: "creditsPackagesSen", value: "500:500,2000:2000,5000:4500,10000:8500", group: "credits", label: "Credit packages (creditsSen:priceSen, comma separated)" },
    { key: "paymentsStripeEnabled", value: "false", group: "credits", label: "Stripe enabled" },
    { key: "paymentsStripeSecretKey", value: "", group: "credits", label: "Stripe secret key (sk_...)" },
    { key: "paymentsStripePublishableKey", value: "", group: "credits", label: "Stripe publishable key (pk_...)" },
    { key: "paymentsStripeWebhookSecret", value: "", group: "credits", label: "Stripe webhook signing secret (whsec_...)" },
    { key: "paymentsIpay88Enabled", value: "false", group: "credits", label: "iPay88 enabled" },
    { key: "paymentsIpay88MerchantCode", value: "", group: "credits", label: "iPay88 merchant code" },
    { key: "paymentsIpay88MerchantKey", value: "", group: "credits", label: "iPay88 merchant key" },
    { key: "paymentsIpay88Sandbox", value: "true", group: "credits", label: "iPay88 sandbox mode" },
  ];
  const WELCOME_SEN = 500;
  for (const s of featureSettings) {
    await db.setting.upsert({ where: { key: s.key }, update: {}, create: s });
  }
  const matrixKey = "aiPermissionMatrix";
  const defaultMatrix: Record<string, string> = {};
  for (const id of ["A1","B1","C1","D1","E1","F1","G1","H1","I1","J1","K1","L1","M1","N1","O1","P1","R1","S1","T1","U1","V1"]) defaultMatrix[id] = "ALLOWED";
  for (const id of ["A2","A3","A4","B2","B3","B4","C2","C3","D2","E2","F2","G2","G3","G4","H2","H3","H4","K2","K3","L2","L3","M2","N2","O2","P3","P4","Q1","Q2","Q3","Q4","R2","S2","S4","T2","U2","W1"]) defaultMatrix[id] = "APPROVAL";
  for (const id of ["A5","A6","B5","C4","D3","D4","E3","F3","G5","H5","I2","I3","I4","J2","J3","K4","L4","M3","N3","O3","P2","P5","S3","T3","U3","V2","V3","V4","V5","W2","W3","X1","X2","X3"]) defaultMatrix[id] = "FORBIDDEN";
  await db.setting.upsert({
    where: { key: matrixKey },
    update: {},
    create: { key: matrixKey, value: JSON.stringify(defaultMatrix), group: "ai", label: "AI permission matrix" },
  });
  for (const u of await db.user.findMany({ select: { id: true, credits: true } })) {
    if (u.credits > 0) continue;
    await db.user.update({ where: { id: u.id }, data: { credits: WELCOME_SEN } });
    await db.creditTransaction.create({
      data: { userId: u.id, delta: WELCOME_SEN, balanceAfter: WELCOME_SEN, reason: "WELCOME_GRANT", note: "Welcome credit" },
    });
  }
  counts.users = await db.user.count();

  console.log("Seed complete:", JSON.stringify(counts));
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await db.$disconnect(); });
