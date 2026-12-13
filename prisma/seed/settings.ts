/** Seeds site settings, demo-user activity (saves, enquiries, viewings, notifications), AI feature settings and welcome credits. */
import type { User } from "@prisma/client";
import { db, IMG, daysAgo, daysFromNow } from "./helpers";
import type { AreaRows } from "./places";
import type { PropIds } from "./properties";

export async function seedSettings() {
  // ================= SETTINGS =================
  const settings: [string, string, string, string][] = [
    ["siteName", "PropertyZentra", "general", "Site name"],
    ["tagline", "Malaysian Subsale Property Intelligence", "general", "Tagline"],
    ["contactEmail", "hello@propertyzentra.my", "general", "Contact email"],
    ["contactPhone", "+603-2711 8888", "general", "Contact phone"],
    ["officeAddress", "Level 20, Menara Ativo, Jalan Kia Peng, 50450 Kuala Lumpur", "general", "Office address"],
    ["currency", "MYR", "general", "Currency"],
    ["heroImage", IMG("hero", 0) || "", "general", "Homepage hero image"],
    ["heroImageSecondary", IMG("hero", 1) || "", "general", "Secondary hero image"],
    ["aiAutoPublish", "false", "ai", "Auto-publish AI content without approval"],
    ["approvalPolicy", "ALL_AI_CONTENT", "ai", "Approval policy"],
    ["aiProvider", "", "ai", "AI provider"], // chosen by the admin in Admin → Settings → AI provider
    ["aiApiKey", "", "ai", "AI provider API key"],
    ["aiBaseUrl", "", "ai", "AI provider base URL"],
    ["aiModel", "", "ai", "AI model"],
    ["aiNetworkAccess", "false", "ai", "AI network access"],
    ["aiModelsCache", "{\"syncedAt\":null,\"source\":null,\"models\":[]}", "ai", "AI models cache"],
    ["aiCustomFlavor", "openai", "ai", "AI custom provider protocol"],
    ["listingExpiryDays", "90", "listings", "Listing expiry (days)"],
    ["featuredSlots", "8", "listings", "Featured listing slots"],
    ["dataDisclaimer", "Transaction records and market statistics shown are seeded sample data for demonstration. Connect NAPIC/JPPH sources in Admin to work with live data.", "data", "Data disclaimer"],
    ["mapProvider", "tomtom-street-light", "maps", "Map style"],
    ["mapProviderApiKey", "", "maps", "TomTom API key"],
    ["footerNote", "PropertyZentra is an independent property intelligence platform. Verify all listing particulars with agents and official sources.", "general", "Footer note"],
  ];
  for (const [key, value, group, label] of settings) {
    await db.setting.create({ data: { key, value, group, label } });
  }
}

export async function seedDemoUserActivity(demoUser: User, agents: User[], admin: User, propIds: PropIds, areaRows: AreaRows) {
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
}

export async function seedFeatureSettingsAndCredits() {
  // ================= AI feature settings + welcome credits =================
  // Credit rows (welcome grant per account + feature defaults) — keep inline
  // (seed runs outside the Next.js module resolution, so avoid @/ imports).
  const featureSettings: { key: string; value: string; group: string; label: string }[] = [
    { key: "creditsEnabled", value: "true", group: "credits", label: "Credit system enabled" },
    { key: "creditsWelcomeGrantSen", value: "500", group: "credits", label: "Welcome grant (sen)" },
    { key: "creditsUsdToMyrRate", value: "4.70", group: "credits", label: "USD→MYR rate for usage billing" },
    { key: "creditsExemptRoles", value: "ADMIN,AGENT", group: "credits", label: "Roles exempt from deduction (comma separated)" },
    { key: "creditsDailyFreeMessages", value: "10", group: "credits", label: "Free AI chat messages per member per day (Malaysia time; 0 = off)" },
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
}
