/**
 * PropertyZentra seed script — realistic Malaysian subsale property content.
 * Run: bun prisma/seed.ts --yes
 * (Without --yes it only explains what would be erased. It ERASES the whole
 * database — users, listings, content, settings incl. the AI provider setup —
 * so never run it on real data; use Admin → Settings → Danger zone →
 * "Remove demo data" to clear demo content instead.)
 *
 * NOTE ON DATA HONESTY: transactions / market statistics seeded here are
 * SAMPLE records (isSample / verified flags) derived from public market
 * report figures. The UI labels them as samples. Connect real NAPIC/JPPH
 * data via Admin -> Research Sources for live data.
 */
import { db } from "./seed/helpers";
import { seedUsers, seedAgentLeads } from "./seed/users";
import { seedAreas, seedProjects } from "./seed/places";
import { seedProperties } from "./seed/properties";
import { seedTransactions, seedMarketStatistics, seedRateRecords, seedBanks } from "./seed/market";
import { seedBlog, seedNews } from "./seed/content";
import { seedAiAgents, seedSources, seedWorkflows, seedApprovals, seedSystemLogs } from "./seed/automation";
import { seedSettings, seedDemoUserActivity, seedFeatureSettingsAndCredits } from "./seed/settings";
import { collectDemoManifest, saveDemoManifest } from "../src/lib/services/demo-data-manifest";

const SAFETY_WARNING = `This script ERASES the entire database (users, listings, content, settings including the
AI provider setup, chat history, API keys, credits, payments and logs) and loads demo data.
Never run it on real data. To clear demo content only, use Admin → Settings → Danger zone →
"Remove demo data". To continue anyway, run: bun prisma/seed.ts --yes`;

async function main() {
  if (!process.argv.includes("--yes")) {
    console.log(SAFETY_WARNING);
    process.exitCode = 1;
    return;
  }
  console.log("Seeding PropertyZentra ...");
  // wipe (order matters for FKs); user-owned chat, API keys, credits and payments go with their users
  await db.$transaction([
    db.aiUsageLog.deleteMany(), db.apiRequestLog.deleteMany(),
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

  // Sections run in this exact order: the seeded RNG is sequential, so
  // reordering them would change every generated number after the move.
  const { admin, agents, demoUser } = await seedUsers();
  await seedAgentLeads(agents);
  const { areas, areaRows } = await seedAreas();
  const projectRows = await seedProjects(areas, areaRows);
  const propIds = await seedProperties(agents, areas, areaRows, projectRows);
  await seedTransactions(areas, areaRows);
  await seedMarketStatistics(areas);
  await seedRateRecords();
  await seedBanks();
  await seedBlog();
  await seedNews();
  await seedAiAgents();
  await seedSources();
  await seedWorkflows();
  await seedApprovals(admin);
  await seedSystemLogs();
  await seedSettings();
  await seedDemoUserActivity(demoUser, agents, admin, propIds, areaRows);

  const counts = {
    users: await db.user.count(), areas: await db.area.count(), projects: await db.project.count(),
    properties: await db.property.count(), transactions: await db.transaction.count(),
    marketStats: await db.marketStatistic.count(), blogs: await db.blogPost.count(),
    news: await db.newsArticle.count(), banks: await db.bank.count(), products: await db.loanProduct.count(),
    agents: await db.aiAgent.count(), sources: await db.researchSource.count(),
    workflows: await db.workflow.count(), approvals: await db.approval.count(), logs: await db.systemLog.count(),
  };

  await seedFeatureSettingsAndCredits();
  counts.users = await db.user.count();

  // record what is demo content, so Admin → Settings → "Remove demo data" can delete exactly it
  await saveDemoManifest(db, await collectDemoManifest(db, "seed"));

  console.log("Seed complete:", JSON.stringify(counts));
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await db.$disconnect(); });
