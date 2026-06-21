// Coverage report: lists every specs/*.json grouped by domain, prints subsection,
// #types, #shells, tier distribution, and total count.
// Flags any spec whose type_taxonomy weight_pct sum is outside 95-105.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const specsDir = path.join(root, "specs");

const files = fs.readdirSync(specsDir).filter((f) => f.endsWith(".json")).sort();

/** @type {Map<string, Array>} */
const byDomain = new Map();
const warnings = [];

for (const f of files) {
  const sp = JSON.parse(fs.readFileSync(path.join(specsDir, f), "utf8"));
  const domain = sp.meta?.domain ?? "(unknown)";
  if (!byDomain.has(domain)) byDomain.set(domain, []);

  const weightSum = (sp.type_taxonomy ?? []).reduce((s, t) => s + (t.weight_pct ?? 0), 0);
  const cal = sp.calibration?.tier_distribution ?? {};
  const entry = {
    file: f,
    subsection: sp.meta?.subsection ?? f,
    types: (sp.type_taxonomy ?? []).length,
    shells: (sp.shells ?? []).length,
    easy: cal.easy_pct ?? "?",
    medium: cal.medium_pct ?? "?",
    hard: cal.hard_pct ?? "?",
    weightSum,
    weightOk: weightSum >= 95 && weightSum <= 105,
  };
  byDomain.get(domain).push(entry);
  if (!entry.weightOk) {
    warnings.push(`  ⚠  ${f}: weight_pct sum = ${weightSum} (expected 95-105)`);
  }
}

// Print grouped report
let totalSpecs = 0;
let totalTypes = 0;
let totalShells = 0;

const domainOrder = [...byDomain.keys()].sort();
for (const domain of domainOrder) {
  const entries = byDomain.get(domain);
  console.log(`\n── ${domain} (${entries.length} spec${entries.length !== 1 ? "s" : ""}) ──`);
  console.log(
    "  " +
      "Subsection".padEnd(60) +
      "Types".padEnd(7) +
      "Shells".padEnd(8) +
      "Easy%".padEnd(7) +
      "Med%".padEnd(6) +
      "Hard%".padEnd(7) +
      "WeightSum"
  );
  console.log("  " + "─".repeat(105));
  for (const e of entries) {
    const warnFlag = e.weightOk ? "   " : " ⚠ ";
    console.log(
      `  ${e.subsection.padEnd(60)}${String(e.types).padEnd(7)}${String(e.shells).padEnd(8)}` +
        `${String(e.easy).padEnd(7)}${String(e.medium).padEnd(6)}${String(e.hard).padEnd(7)}` +
        `${e.weightSum}${warnFlag}`
    );
    totalSpecs++;
    totalTypes += e.types;
    totalShells += e.shells;
  }
}

console.log("\n" + "═".repeat(110));
console.log(`TOTALS  Specs: ${totalSpecs}  |  Type entries: ${totalTypes}  |  Shells: ${totalShells}`);

if (warnings.length) {
  console.log(`\nWEIGHT FLAGS (${warnings.length} spec(s) have type_taxonomy weight_pct sum outside 95-105):`);
  warnings.forEach((w) => console.log(w));
} else {
  console.log("\nAll weight sums within 95-105. ✓");
}
// Exit 0 — weight flags are informational, not blocking.
process.exit(0);
