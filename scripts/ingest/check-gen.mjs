// Run the production math verifier over a generated batch to catch any wrong keys.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const { verifyMathAnswer } = await import(path.join(__dirname, ".build", "mathverify.js"));
const file = process.argv[2];
const items = JSON.parse(fs.readFileSync(file, "utf8"));
let ok = 0, bad = 0, abstain = 0;
for (const it of items) {
  const note = verifyMathAnswer(it);
  if (note === null) { abstain++; }
  else if (note === "") { ok++; }
  else { bad++; console.log(`  ✗ ${it.item_id}: ${note}\n     stem: ${String(it.stem).replace(/\n/g," ").slice(0,80)}  key=${it.key}`); }
}
console.log(`${path.basename(file)}:  verified-correct ${ok}   WRONG ${bad}   abstain ${abstain}   (of ${items.length})`);
if (bad) process.exitCode = 1;
