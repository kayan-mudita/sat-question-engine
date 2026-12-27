import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
let revision = process.env.COMMIT_REF || "unknown";
try { revision = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(); } catch { /* source archive */ }
writeFileSync(new URL("../lib/build-info.json", import.meta.url), JSON.stringify({ revision }) + "\n");
