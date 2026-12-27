// Run focused production regression tests; do not mirror the implementation here.
import { execFileSync } from "node:child_process";
execFileSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "tests/verification.test.ts", "tests/generation.test.ts"], { stdio: "inherit" });
