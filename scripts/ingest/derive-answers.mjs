// Fidelity ingestion — stage 3: independently DERIVE the answer to each transcribed
// math item using the production verifier (lib/mathverify.ts), reusing the exact code
// that guards live generation. For each item we try every option letter as the key and
// keep the letter the verifier CONFIRMS ("" == correct). Verifier abstains (null) on
// items it can't parse — that's expected and reported, not a failure.
//
// Usage: node scripts/ingest/derive-answers.mjs <transcribed json> [outfile]
// Requires: node scripts/ingest/build-verify.mjs first (transpiles the TS via tsc).
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BUILD = path.join(__dirname, ".build");
const { verifyMathAnswer } = await import(path.join(BUILD, "mathverify.js"));

const inFile = process.argv[2];
const data = JSON.parse(fs.readFileSync(inFile, "utf8"));
const LETTERS = ["A", "B", "C", "D"];

let confirmed = 0, abstained = 0, mismatch = 0;
const results = [];
for (const it of data.items) {
  const isMC = it.options && Object.keys(it.options).length > 0;
  const base = { item_id: it.cb_id, type_tag: it.item_type, format: isMC ? "MC" : "SPR",
    tier: it.tier_est ?? "Medium", stem: it.stem, options: it.options, key: it.key };

  // Derive: which letter does the verifier confirm?
  const derived = [];
  for (const L of (isMC ? LETTERS : [null])) {
    const trial = { ...base, key: L ?? it.key };
    const note = verifyMathAnswer(trial);
    if (note === "") derived.push(L ?? it.key);
  }

  const humanKey = it.key;
  let status, method;
  if (derived.length === 1) {
    method = "mathverify";
    if (derived[0] === humanKey) { status = "CONFIRMED"; confirmed++; }
    else { status = "MISMATCH"; mismatch++; }
  } else if (derived.length === 0) {
    method = "unverified (verifier abstains)";
    status = "ABSTAIN"; abstained++;
  } else {
    method = "ambiguous";
    status = "AMBIGUOUS"; abstained++;
  }
  results.push({ cb_id: it.cb_id, type: it.item_type, human_key: humanKey,
    derived_key: derived.length === 1 ? derived[0] : derived, status, method });
}

console.log(`\n  ${data.spec_id}  (${data.items.length} items)`);
console.log("  " + "-".repeat(74));
for (const r of results) {
  const flag = r.status === "CONFIRMED" ? "✓" : r.status === "MISMATCH" ? "✗ MISMATCH" : "·";
  const dk = Array.isArray(r.derived_key) ? `[${r.derived_key.join(",")}]` : r.derived_key;
  console.log(`  ${flag}  ${r.cb_id}  ${r.type.padEnd(34)} human=${r.human_key}  derived=${String(dk).padEnd(6)} ${r.status === "ABSTAIN" || r.status === "AMBIGUOUS" ? "(" + r.method + ")" : ""}`);
}
console.log("  " + "-".repeat(74));
console.log(`  verifier-CONFIRMED: ${confirmed}/${data.items.length}   abstained: ${abstained}   MISMATCH: ${mismatch}`);
if (mismatch > 0) { console.log("\n  !! MISMATCH means a transcribed key disagrees with the deterministic solver — investigate."); process.exitCode = 1; }

const outFile = process.argv[3];
if (outFile) fs.writeFileSync(outFile, JSON.stringify({ spec_id: data.spec_id, results }, null, 2));
