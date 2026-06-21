// Validate every specs/*.json against the canonical schema. Usage: node scripts/validate-specs.mjs [file]
import fs from "fs";
import path from "path";
import Ajv from "ajv";

const root = process.cwd();
const schema = JSON.parse(fs.readFileSync(path.join(root, "schema/specpack.schema.json"), "utf8"));
const ajv = new Ajv({ allErrors: true, strict: false });
const validate = ajv.compile(schema);

const arg = process.argv[2];
const dir = path.join(root, "specs");
const files = arg
  ? [path.isAbsolute(arg) ? arg : path.join(root, arg)]
  : fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => path.join(dir, f)) : [];

let fail = 0;
for (const f of files) {
  let data;
  try { data = JSON.parse(fs.readFileSync(f, "utf8")); }
  catch (e) { console.error(`✗ ${path.basename(f)} — invalid JSON: ${e.message}`); fail++; continue; }
  const ok = validate(data);
  if (ok) {
    const tt = data.type_taxonomy?.length ?? 0;
    const sh = data.shells?.length ?? 0;
    console.log(`✓ ${path.basename(f)} — ${tt} types, ${sh} shells, n=${data.meta?.source_corpus_size ?? "?"}`);
  } else {
    console.error(`✗ ${path.basename(f)}`);
    for (const e of validate.errors ?? []) console.error(`    ${e.instancePath || "/"} ${e.message}`);
    fail++;
  }
}
console.log(`\n${files.length - fail}/${files.length} valid`);
process.exit(fail ? 1 : 0);
