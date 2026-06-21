// Smoke test: structural validation of all specs/*.json.
// No API key, no network. Reads JSON directly and asserts prompt-relevant fields exist.
// For each spec:
//   1. Asserts required structural fields (meta.subsection, shells >= 1, levers >= 3,
//      phrasing_library non-empty, verification_rules non-empty).
//   2. Simulates assemblePrompt by building a string from spec fields and asserts it is
//      non-empty and contains the subsection name + at least one shell tag.
//   3. Builds 2 synthetic dummy items (one MC, one SPR) and runs a structural verify
//      re-implementation to confirm the verifier logic runs without throwing.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const specsDir = path.join(root, "specs");

const files = fs.readdirSync(specsDir).filter((f) => f.endsWith(".json")).sort();

// ── Minimal structural verifier (mirrors lib/verify.ts logic) ───────────────
const SPR_POS_MAX = 5;
const SPR_NEG_MAX = 6;

function parseNum(s) {
  if (s == null) return null;
  const t = String(s).replace(/^\$/, "").replace(/,/g, "").trim();
  if (/^-?\d+(\.\d+)?$/.test(t)) return parseFloat(t);
  const frac = t.match(/^(-?\d+)\/(\d+)$/);
  if (frac) return parseInt(frac[1]) / parseInt(frac[2]);
  return null;
}

function structuralVerify(item) {
  const notes = [];
  if (item.format === "MC") {
    const opts = item.options ?? {};
    const vals = ["A", "B", "C", "D"].map((k) => opts[k]);
    if (vals.some((v) => v == null || String(v).trim() === "")) notes.push("MC missing one of 4 options");
    const norm = vals.map((v) => String(v).trim());
    if (new Set(norm).size !== norm.length) notes.push("duplicate-value leak: two options identical");
    if (!["A", "B", "C", "D"].includes(item.key)) notes.push(`MC key must be A-D, got '${item.key}'`);
    const nums = norm.map(parseNum);
    if (nums.every((n) => n !== null)) {
      const arr = nums;
      const asc = arr.every((n, i) => i === 0 || n >= arr[i - 1]);
      const desc = arr.every((n, i) => i === 0 || n <= arr[i - 1]);
      if (!asc && !desc) notes.push("numeric MC options not monotone");
    }
  } else if (item.format === "SPR") {
    if (item.options && Object.keys(item.options).length) notes.push("SPR should not carry options");
    const key = String(item.key).trim();
    const len = key.length;
    const neg = key.startsWith("-");
    const max = neg ? SPR_NEG_MAX : SPR_POS_MAX;
    if (len > max) notes.push(`SPR key '${key}' exceeds ${max}-char grid limit`);
    if (/[,$%]| /.test(key)) notes.push("SPR key has banned char (comma/$/%/space)");
    if (/\d+\s+\d+\/\d+/.test(key)) notes.push("SPR key looks like a mixed number (banned)");
    if (parseNum(key) === null && !key.includes("/")) notes.push("SPR key not a clean number/fraction");
  }
  if (!item.stem || item.stem.trim().length < 5) notes.push("stem too short/empty");
  return { item_id: item.item_id, pass: notes.length === 0, notes };
}

// ── Minimal prompt assembler (simulates assemblePrompt without TS imports) ──
function simulatePrompt(sp) {
  const lines = [
    `You are an expert SAT ${sp.meta.test} item writer for the subsection: "${sp.meta.subsection}" (${sp.meta.domain}).`,
    `Generate ORIGINAL, test-faithful items. Never reproduce real published items. Vary shell parameters.`,
    sp.meta.scope_guard ? `Scope guard: ${sp.meta.scope_guard}` : "",
    `# ITEM TYPES`,
    ...sp.type_taxonomy.map((t) => `- ${t.tag} (${t.weight_pct}%): ${t.definition}`),
    `# SHELLS`,
    ...sp.shells.map((s) => `- [${s.tag}] stem: ${s.stem_template}`),
    `# PHRASING`,
    ...sp.phrasing_library.map((p) => `- ${p}`),
    `# SELF-CHECK each item before emitting`,
    ...sp.verification_rules.map((r) => `- (${r.applies_to}) ${r.check}`),
  ];
  return lines.filter(Boolean).join("\n");
}

// ── Run tests ────────────────────────────────────────────────────────────────
let passed = 0;
let failed = 0;
const errors = [];

for (const f of files) {
  const specFile = path.join(specsDir, f);
  let sp;
  try {
    sp = JSON.parse(fs.readFileSync(specFile, "utf8"));
  } catch (e) {
    console.error(`FAIL ${f}: JSON parse error: ${e.message}`);
    failed++;
    errors.push(f);
    continue;
  }

  const specErrors = [];

  // 1. Required structural fields
  if (!sp.meta?.subsection) specErrors.push("missing meta.subsection");
  if (!sp.shells || sp.shells.length < 1) specErrors.push("shells must have >= 1 entry");
  if (!sp.difficulty?.levers || sp.difficulty.levers.length < 3)
    specErrors.push(`levers must have >= 3 entries (got ${sp.difficulty?.levers?.length ?? 0})`);
  if (!sp.phrasing_library || sp.phrasing_library.length === 0) specErrors.push("phrasing_library is empty");
  if (!sp.verification_rules || sp.verification_rules.length === 0) specErrors.push("verification_rules is empty");

  // 2. Prompt simulation: non-empty, contains subsection name + >= 1 shell tag
  const prompt = simulatePrompt(sp);
  if (!prompt || prompt.trim().length === 0) {
    specErrors.push("simulated prompt is empty");
  } else {
    if (!prompt.includes(sp.meta.subsection)) specErrors.push("prompt does not contain subsection name");
    const shellTags = (sp.shells ?? []).map((s) => s.tag);
    const hasShellTag = shellTags.some((tag) => prompt.includes(`[${tag}]`));
    if (!hasShellTag) specErrors.push("prompt does not contain any shell tag");
  }

  // 3. Structural verify on synthetic items — must not throw
  try {
    // Build valid MC item
    const mcItem = {
      item_id: `${sp.meta.id ?? f}-SMOKE-MC`,
      type_tag: sp.type_taxonomy[0]?.tag ?? "test",
      format: "MC",
      tier: "Easy",
      stem: "Which of the following is correct?",
      options: { A: "1", B: "2", C: "3", D: "4" },
      key: "A",
    };
    const mcResult = structuralVerify(mcItem);
    if (typeof mcResult.pass !== "boolean") specErrors.push("structuralVerify MC: result.pass is not boolean");

    // Build valid SPR item
    const sprItem = {
      item_id: `${sp.meta.id ?? f}-SMOKE-SPR`,
      type_tag: sp.type_taxonomy[0]?.tag ?? "test",
      format: "SPR",
      tier: "Medium",
      stem: "What is the value of x?",
      key: "12",
    };
    const sprResult = structuralVerify(sprItem);
    if (typeof sprResult.pass !== "boolean") specErrors.push("structuralVerify SPR: result.pass is not boolean");

    // Verify that expected-pass items actually pass
    if (!mcResult.pass) specErrors.push(`structuralVerify MC unexpectedly failed: ${mcResult.notes.join("; ")}`);
    if (!sprResult.pass) specErrors.push(`structuralVerify SPR unexpectedly failed: ${sprResult.notes.join("; ")}`);
  } catch (e) {
    specErrors.push(`structuralVerify threw: ${e.message}`);
  }

  if (specErrors.length === 0) {
    console.log(`✓ ${f}`);
    passed++;
  } else {
    console.error(`✗ ${f}`);
    specErrors.forEach((e) => console.error(`    ${e}`));
    failed++;
    errors.push(f);
  }
}

console.log(`\n${passed}/${files.length} specs passed smoke test`);
if (failed > 0) {
  console.error(`\nFailed: ${errors.join(", ")}`);
  process.exit(1);
} else {
  process.exit(0);
}
