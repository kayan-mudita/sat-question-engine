// Transpile the production verifier (lib/mathexpr.ts + lib/mathverify.ts) to plain JS
// in scripts/ingest/.build so derive-answers.mjs can import the REAL code (no reimpl).
import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "../..");
const out = path.join(__dirname, ".build");
fs.mkdirSync(out, { recursive: true });

const tsc = path.join(root, "node_modules/.bin/tsc");
const files = ["lib/mathexpr.ts", "lib/mathverify.ts"].map((f) => path.join(root, f)).join(" ");
// mathverify's only value import is ./mathexpr; specpack is type-only (erased).
execSync(
  `${tsc} ${files} --outDir ${out} --module commonjs --target es2020 --moduleResolution node --skipLibCheck --esModuleInterop --rootDir ${path.join(root, "lib")}`,
  { stdio: "inherit" }
);
console.log("built ->", out);
