// Builds the near-copy index from a private file of real questions. Neither file belongs in Git.
// Usage: node --experimental-strip-types scripts/build-copy-index.mjs <questions.json> [output]
import fs from "node:fs";
import path from "node:path";
import { buildCopyIndex, copyIndexPath } from "../lib/near-copy.ts";
const [source, output = copyIndexPath()] = process.argv.slice(2);
if (!source) throw new Error("Give the path to the private questions file");
const index = buildCopyIndex(Object.values(JSON.parse(fs.readFileSync(source, "utf8"))));
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, JSON.stringify(index));
console.log(`${index.questions.length} questions indexed`);
