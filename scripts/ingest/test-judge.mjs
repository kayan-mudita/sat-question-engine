// Validate the R&W LLM judge against ground-truth CB-keyed items (must agree or abstain,
// never confidently disagree) and, optionally, against a generated batch (should catch
// deliberately/accidentally wrong keys). Usage: node test-judge.mjs <transcribed-or-compare json> [--mutate]
import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "../..");
for (const line of fs.readFileSync(path.join(root, ".env.local"), "utf8").split("\n")) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/); if (m) process.env[m[1]] = m[2];
}
process.env.SAT_GEN_TIMEOUT_MS ||= "60000";

const build = path.join(__dirname, ".build-judge");
fs.mkdirSync(build, { recursive: true });
const tsc = path.join(root, "node_modules/.bin/tsc");
execSync(`${tsc} ${["lib/rwjudge.ts", "lib/anthropic.ts", "lib/specpack.ts"].map((f) => path.join(root, f)).join(" ")} --outDir ${build} --module commonjs --target es2020 --moduleResolution node --skipLibCheck --esModuleInterop --rootDir ${path.join(root, "lib")}`, { stdio: "inherit" });
const { judgeRWAnswer } = await import(path.join(build, "rwjudge.js"));

const file = process.argv[2];
const mutate = process.argv.includes("--mutate");
const data = JSON.parse(fs.readFileSync(file, "utf8"));
const items = (data.items ?? data).map((it, i) => ({
  item_id: it.cb_id || it.item_id || `IT-${i}`,
  format: it.format || (it.options ? "MC" : "SPR"),
  passage: it.passage, stem: it.stem, options: it.options, key: it.key,
}));

let agree = 0, abstain = 0, wrong = 0, ambiguous = 0;
for (const it of items) {
  if (it.format !== "MC") { continue; }
  // Optional: flip the key to a wrong option to confirm the judge CATCHES a wrong key.
  let testItem = it, expectedFlip = null;
  if (mutate) {
    const wrongL = ["A","B","C","D"].find((L) => L !== it.key && it.options[L] != null);
    testItem = { ...it, key: wrongL }; expectedFlip = wrongL;
  }
  const v = await judgeRWAnswer(testItem);
  const tag = v.status === "confirmed" ? "✓ agree" : v.status === "abstain" ? "· abstain" : v.status === "wrong" ? "✗ WRONG-KEY" : "~ ambiguous";
  console.log(`  ${tag.padEnd(12)} ${it.item_id}  key=${testItem.key}${expectedFlip?` (flipped from ${it.key})`:""}  judge=${v.judgeKey ?? "?"} conf=${v.confidence?.toFixed(2) ?? "-"}`);
  if (v.status === "confirmed") agree++; else if (v.status === "abstain") abstain++; else if (v.status === "wrong") wrong++; else ambiguous++;
}
console.log(`\n  agree ${agree}  abstain ${abstain}  flagged-wrong ${wrong}  ambiguous ${ambiguous}  (of ${items.filter(i=>i.format==='MC').length} MC)`);
if (mutate) console.log(`  [mutate mode] flagged-wrong should be HIGH (judge catching the flipped keys)`);
else console.log(`  [ground truth] flagged-wrong should be 0 (judge must not disagree with real CB keys)`);
