/** Seeds sale, rental, pending and sold property listings across the seeded areas and projects. */
import type { User } from "@prisma/client";
import { db, imgList, between, daysAgo, daysAhead } from "./helpers";
import { FAC, type AreaSeed, type AreaRows, type ProjectRows } from "./places";

export type PropIds = Record<number, { id: string; price: number; areaId: string | null; sale: boolean; agentId: string }>;

export async function seedProperties(agents: User[], areas: AreaSeed[], areaRows: AreaRows, projectRows: ProjectRows) {
  // ================= PROPERTIES =================
    const agentAt = (i: number) => agents[i % agents.length];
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
    const listing = props[i];
    const area = areas.find((x) => x.slug === listing.area)!;
    const agent = agentAt(listing.agent);
    const priceHistory = listing.orig
      ? JSON.stringify([
          { price: listing.orig, date: daysAgo(listing.days + 30).toISOString() },
          { price: listing.price, date: daysAgo(listing.days).toISOString() },
        ])
      : null;
    const row = await db.property.create({
      data: {
        slug: `${slugify(listing.t)}-${i + 1}`, title: listing.t,
        description: listing.desc || `${listing.bed} bedroom / ${listing.bath} bathroom ${listing.type.toLowerCase().replace(/_/g, " ")} in ${area.name}. ${listing.sale ? "Asking price RM" + listing.price.toLocaleString("en-MY") + ". " : "Rental RM" + listing.price.toLocaleString("en-MY") + "/month. "}Contact the listed agent for viewing arrangements and full unit particulars.`,
        listingType: listing.sale ? "SALE" : "RENT", propertyType: listing.type, price: listing.price, originalPrice: listing.orig || null,
        priceHistory, areaId: areaRows[listing.area].id, projectId: listing.project ? projectRows[listing.project].id : null,
        address: `${area.name}, ${area.city}`, postcode: area.postcode, city: area.city, state: area.state,
        latitude: area.lat + between(-0.005, 0.005), longitude: area.lng + between(-0.005, 0.005),
        bedrooms: listing.bed, bathrooms: listing.bath, carParks: listing.cp, builtUp: listing.built, landArea: listing.land || null,
        floor: listing.floor || null, totalFloors: listing.floor ? 38 : null, tenure: listing.tenure,
        furnish: listing.furnish || null, condition: listing.cond || null, occupancy: listing.occ || null,
        maintenanceFee: listing.fee || null, facilities: JSON.stringify(listing.type.match(/CONDO|SERVICED|APARTMENT/) ? FAC.condo.slice(0, 10) : ["24-Hour Security", "Playground", "Landscaped Garden"]),
        images: imgFor(listing, i), videoUrl: null,
        agentId: agent.id, agentName: agent.name, agentPhone: agent.phone, agentWhatsapp: agent.phone, agentEmail: agent.email, agency: agent.agency,
        status: listing.status || "ACTIVE", verification: listing.verif || "AGENT_SUBMITTED", source: "AGENT_SUBMIT",
        featured: !!listing.featured, viewCount: Math.floor(between(40, 900)),
        postedAt: daysAgo(listing.days), expiresAt: daysAhead(90 - listing.days > 0 ? 90 - listing.days : 10),
        createdAt: daysAgo(listing.days), updatedAt: daysAgo(Math.max(0, listing.days - 2)),
      },
    });
    propIds[i] = { id: row.id, price: listing.price, areaId: areaRows[listing.area].id, sale: listing.sale, agentId: agent.id };
  }

  return propIds;
}
