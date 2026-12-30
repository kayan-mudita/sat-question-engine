import { compileExpr } from "./mathexpr";
import type { Item } from "./specpack";

const isObject = (v: unknown): v is Record<string, any> => !!v && typeof v === "object" && !Array.isArray(v);
export const validId = (v: unknown): v is string => typeof v === "string" && /^[a-zA-Z0-9_-]{1,120}$/.test(v);
export function validateFigure(value: unknown): string[] {
  if (!isObject(value)) return ["figure must be an object"];
  const errors: string[] = [];
  let nodes = 0;
  function bounded(v: unknown, depth = 0): void {
    if (++nodes > 5000 || depth > 16) throw new Error("figure is too complex");
    if (typeof v === "number" && (!Number.isFinite(v) || Math.abs(v) > 1e9)) throw new Error("invalid figure number");
    if (typeof v === "string" && v.length > 2048) throw new Error("figure text is too long");
    if (Array.isArray(v)) { if (v.length > 500) throw new Error("figure array is too long"); v.forEach((x) => bounded(x, depth + 1)); }
    else if (isObject(v)) Object.values(v).forEach((x) => bounded(x, depth + 1));
  }
  try { bounded(value); } catch (e) { return [(e as Error).message]; }
  const range = (v: unknown) => Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === "number" && Number.isFinite(n)) && v[1] > v[0];
  switch (value.kind) {
    case "function_graph":
      if (!range(value.xRange) || !range(value.yRange)) errors.push("invalid graph ranges");
      if (!Array.isArray(value.functions) || !value.functions.length || value.functions.length > 10
        || value.functions.some((f: any) => !isObject(f) || typeof f.expr !== "string" || !compileExpr(f.expr))) errors.push("invalid graph expression");
      break;
    case "geometry":
      for (const field of ["points", "segments", "polygons", "circles", "ellipses", "angles", "labels"]) {
        if (value[field] != null && !Array.isArray(value[field])) errors.push(`invalid geometry ${field}`);
      }
      break;
    case "data_plot":
      if (!["scatter", "line", "bar", "dot", "histogram", "box"].includes(value.type)) errors.push("invalid plot type");
      for (const field of ["points", "bars", "values", "categories", "series"]) {
        if (value[field] != null && !Array.isArray(value[field])) errors.push(`invalid plot ${field}`);
      }
      if (value.bestFit?.expr && !compileExpr(value.bestFit.expr)) errors.push("invalid trend expression");
      break;
    case "table":
      if (!Array.isArray(value.headers) || !value.headers.length || value.headers.some((h: unknown) => typeof h !== "string")) errors.push("invalid table headers");
      if (!Array.isArray(value.rows) || value.rows.some((r: unknown) => !Array.isArray(r) || r.length !== value.headers?.length || r.some((c: unknown) => typeof c !== "string" && typeof c !== "number"))) errors.push("invalid table rows");
      break;
    case "number_line":
      if (!range([value.min, value.max]) || (value.step != null && (!(value.step > 0) || (value.max - value.min) / value.step > 1000))) errors.push("invalid number-line range or step");
      break;
    default: errors.push("unknown figure kind");
  }
  return errors;
}

export function validateItem(value: unknown): string[] {
  if (!isObject(value)) return ["item must be an object"];
  const errors: string[] = [];
  if (!validId(value.item_id)) errors.push("invalid item id");
  if (typeof value.type_tag !== "string" || !value.type_tag || value.type_tag.length > 200) errors.push("invalid item type");
  if (!["MC", "SPR"].includes(value.format)) errors.push("invalid format");
  if (!["Easy", "Medium", "Hard"].includes(value.tier)) errors.push("invalid difficulty");
  if (typeof value.stem !== "string" || value.stem.trim().length < 5 || value.stem.length > 20000) errors.push("invalid stem");
  if (typeof value.key !== "string" || !value.key || value.key.length > 1000) errors.push("invalid key");
  for (const field of ["passage", "topic", "attribution", "rationale", "spr_accepted_forms"]) {
    if (value[field] != null && (typeof value[field] !== "string" || value[field].length > 30000)) errors.push(`invalid ${field}`);
  }
  if (value.format === "MC" && (!isObject(value.options) || ["A", "B", "C", "D"].some((k) => typeof value.options[k] !== "string" || !value.options[k].trim() || value.options[k].length > 10000))) errors.push("MC requires four text options");
  if (value.figure != null) errors.push(...validateFigure(value.figure));
  if (value.optionFigures != null) {
    if (!isObject(value.optionFigures)) errors.push("invalid option figures");
    else for (const [key, figure] of Object.entries(value.optionFigures)) {
      if (!["A", "B", "C", "D"].includes(key)) errors.push("invalid option figure key");
      errors.push(...validateFigure(figure));
    }
  }
  return errors;
}

// Written questions always carry a check result; anything short of "confirmed" stays away from students.
export function studentReady(item: Item): boolean {
  const status = item.qa?.verification;
  return status === undefined || status === "confirmed";
}

export function invalidateVerification(item: Item): Item {
  const { qa: _qa, ...content } = item;
  return { ...content, qa: { verification: "unchecked", verify_notes: ["Edited or imported item; recheck required"] } };
}
