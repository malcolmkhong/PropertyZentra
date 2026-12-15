/**
 * [INPUT]: depends on `bun audit --production --json` output and scripts/security-audit-baseline.json
 * [OUTPUT]: fails on new high/critical production dependency advisories; `--write-baseline` refreshes the accepted baseline file
 * [POS]: pre-merge dependency security gate shared by Verify and auto-promote; existing accepted advisories stay visible in the baseline
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

type Advisory = {
  id: number;
  url: string;
  title: string;
  severity: string;
  vulnerable_versions: string;
};
type AuditReport = Record<string, Advisory[]>;
type Baseline = {
  generatedAt: string;
  policy: string;
  advisories: Array<{ package: string; id: number; url: string; title: string; severity: string; vulnerable_versions: string }>;
};

const SEVERITY_RANK: Record<string, number> = { low: 1, moderate: 2, high: 3, critical: 4 };
const BASELINE_FILE = "scripts/security-audit-baseline.json";
const writeBaseline = process.argv.includes("--write-baseline");

const result = spawnSync("bun", ["audit", "--production", "--json"], {
  encoding: "utf8",
  maxBuffer: 30 * 1024 * 1024,
  shell: process.platform === "win32",
});

let report: AuditReport = {};
const stdout = (result.stdout ?? "").trim();
if (stdout) {
  try {
    report = JSON.parse(stdout) as AuditReport;
  } catch {
    console.error("Could not parse `bun audit --production --json` output");
    if (result.stderr) console.error(result.stderr.trim());
    process.exit(1);
  }
} else if ((result.stderr ?? "").trim()) {
  console.error("bun audit failed:");
  console.error(result.stderr.trim());
  process.exit(1);
}

const currentHigh: Baseline["advisories"] = [];
for (const [packageName, advisories] of Object.entries(report)) {
  for (const advisory of advisories) {
    const severity = String(advisory.severity ?? "").toLowerCase();
    if ((SEVERITY_RANK[severity] ?? 0) < SEVERITY_RANK.high) continue;
    currentHigh.push({
      package: packageName,
      id: advisory.id,
      url: advisory.url,
      title: advisory.title,
      severity,
      vulnerable_versions: advisory.vulnerable_versions,
    });
  }
}
currentHigh.sort((a, b) => `${a.package}:${a.id}`.localeCompare(`${b.package}:${b.id}`));

if (writeBaseline) {
  const baseline: Baseline = {
    generatedAt: new Date().toISOString(),
    policy:
      "Accepted production advisories present on 2026-12-16. Any new high/critical advisory fails CI. Reduce this list by upgrading dependencies; do not add entries without an owner decision.",
    advisories: currentHigh,
  };
  writeFileSync(BASELINE_FILE, JSON.stringify(baseline, null, 2) + "\n", "utf8");
  console.log(`Wrote ${currentHigh.length} accepted high/critical advisories to ${BASELINE_FILE}`);
  process.exit(0);
}

let accepted: Set<string>;
try {
  const baseline = JSON.parse(readFileSync(BASELINE_FILE, "utf8")) as Baseline;
  accepted = new Set(baseline.advisories.map((item) => `${item.package}:${item.id}`));
} catch {
  console.error(`Missing or invalid ${BASELINE_FILE}; run 'bun scripts/security-audit.ts --write-baseline' only during an owner-approved baseline update`);
  process.exit(1);
}

const newAdvisories = currentHigh.filter((item) => !accepted.has(`${item.package}:${item.id}`));
const counts = currentHigh.reduce<Record<string, number>>((acc, item) => {
  acc[item.severity] = (acc[item.severity] ?? 0) + 1;
  return acc;
}, {});
console.log(
  `Production audit: ${currentHigh.length} high/critical advisories (${Object.entries(counts)
    .map(([severity, count]) => `${count} ${severity}`)
    .join(", ") || "none"}), ${accepted.size} accepted in baseline, ${newAdvisories.length} new.`,
);

if (newAdvisories.length > 0) {
  console.error("New high/critical production dependency advisories found:");
  for (const item of newAdvisories) {
    console.error(`- ${item.package}: ${item.severity} ${item.id} ${item.title} (${item.url})`);
  }
  process.exit(1);
}
console.log("Dependency security check passed: no new high/critical advisories.");
