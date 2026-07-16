// Before/after generation comparison: generate a small batch for a subsection with
// exemplars OFF (baseline) then ON (corpus few-shot), through the real prompt assembler
// and the production LLM client. Writes both raw outputs for side-by-side inspection.
//
// Usage: node scripts/ingest/gen-compare.mjs <spec_id> [count]
import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "../..");

// Load .env.local (OPENROUTER_API_KEY, SAT_GEN_MODEL) into process.env.
for (const line of fs.readFileSync(path.join(root, ".env.local"), "utf8").split("\n")) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] = m[2];
}
process.env.SAT_GEN_TIMEOUT_MS ||= "180000";

// Transpile the prompt graph + LLM client to plain JS.
const build = path.join(__dirname, ".build-prompt");
fs.mkdirSync(build, { recursive: true });
const tsc = path.join(root, "node_modules/.bin/tsc");
const entry = ["lib/prompt.ts", "lib/anthropic.ts", "lib/specpack.ts", "lib/verify.ts"].map((f) => path.join(root, f)).join(" ");
execSync(`${tsc} ${entry} --outDir ${build} --module commonjs --target es2020 --moduleResolution node --skipLibCheck --esModuleInterop --rootDir ${path.join(root, "lib")}`,
  { stdio: "inherit" });

const { assemblePrompt } = await import(path.join(build, "prompt.js"));
const { loadSpecPack } = await import(path.join(build, "specpack.js"));
const { generateJSON, extractJSONArray, GEN_MODEL } = await import(path.join(build, "anthropic.js"));
const { sanitizeItem } = await import(path.join(build, "verify.js"));

const specId = process.argv[2];
const count = Number(process.argv[3] || 6);
const sp = loadSpecPack(specId);
if (!sp) { console.error("no spec", specId); process.exit(1); }

async function run(useExemplars) {
  const { system, user } = assemblePrompt(sp, { count, use_exemplars: useExemplars });
  const t0 = Date.now();
  const raw = await generateJSON(system, user, 16000);
  const items = extractJSONArray(raw).map((it) => sanitizeItem(it)); // production applies sanitizeItem
  return { items, ms: Date.now() - t0, systemLen: system.length };
}

console.log(`\nModel: ${GEN_MODEL}   Spec: ${specId}   Count: ${count}\n`);
const outDir = path.join(root, "corpus", "exemplars", "compare");
fs.mkdirSync(outDir, { recursive: true });

console.log("Generating BEFORE (no exemplars)...");
const before = await run(false);
console.log(`  ${before.items.length} items in ${(before.ms/1000).toFixed(1)}s (system ${before.systemLen} chars)`);

console.log("Generating AFTER (corpus exemplars)...");
const after = await run(true);
console.log(`  ${after.items.length} items in ${(after.ms/1000).toFixed(1)}s (system ${after.systemLen} chars, +${after.systemLen - before.systemLen} for exemplars)`);

fs.writeFileSync(path.join(outDir, `${specId}.before.json`), JSON.stringify(before.items, null, 2));
fs.writeFileSync(path.join(outDir, `${specId}.after.json`), JSON.stringify(after.items, null, 2));
console.log(`\nWrote corpus/exemplars/compare/${specId}.{before,after}.json`);

// Compact digest to stdout.
const digest = (items) => items.map((it, i) =>
  `  ${i + 1}. [${it.tier}/${it.type_tag}] ${String(it.stem).replace(/\n/g, " ").slice(0, 90)}${it.options ? `  {${["A","B","C","D"].map(L => it.options[L]).filter(Boolean).join(" | ").slice(0,70)}}` : ""}  key=${it.key}`
).join("\n");
console.log("\n===== BEFORE =====\n" + digest(before.items));
console.log("\n===== AFTER =====\n" + digest(after.items));
