// Canonical SpecPack + Item types. Mirrors schema/specpack.schema.json.
import fs from "fs";
import path from "path";
import type { FigureSpec } from "./figure-spec";

export type Tier = "Easy" | "Medium" | "Hard";
export type Format = "MC" | "SPR";

export type TierKey = "easy" | "medium" | "hard";
export interface Range { median: number; low: number; high: number; }
// Measured from the real questions, except steps_judged.
export interface TierStats { questions: number; typed_answer_pct: number; figure_pct: number; words: Range; choice_words?: Range; steps_judged?: number; }

export interface Lever { name: string; score_0: string; score_1: string; score_2: string; }
export interface TypeEntry { tag: string; weight_pct: number; per_batch_20?: string; definition: string; tier_range?: string; shell_ref?: string;
  counts?: Record<TierKey, Record<Format, number>>; figure_pct?: number; evidence_ids?: string[]; }
export interface Shell { tag: string; formats: Format[]; params?: string; stem_template: string; key: string; distractors: Record<string, string>; }
export interface VerificationRule { id: string; applies_to: string; check: string; on_fail?: "regenerate" | "repair" | "flag"; }

export interface SpecPack {
  meta: {
    id: string; subsection: string; domain: string; test: "Math" | "Reading and Writing";
    version: string; source_corpus_size?: number; scope_guard?: string; item_code_prefix?: string; corpus_note?: string;
  };
  difficulty: {
    tier_bands: { easy: string; medium: string; hard: string };
    levers: Lever[];
    score_to_tier: { easy_max: number; medium_max: number; max_possible: number };
    overrides?: { condition: string; action: string }[];
  };
  type_taxonomy: TypeEntry[];
  distractor_archetypes: {
    definitions: Record<string, string>;
    per_tier_proportions: { easy: Record<string, number>; medium: Record<string, number>; hard: Record<string, number> };
    design_implication?: string;
    per_type_proportions?: Record<string, Record<string, number>>;
    uncoded_pct?: number;
  };
  shells: Shell[];
  fidelity: { mc_spr_ratio: string; difficulty_mix: string; spr_placement?: string; constraints?: string[]; passage_source_policy?: string[]; default_blueprint?: string; };
  phrasing_library: string[];
  skill_boundary_policy?: string[];
  avoid_list?: string[];
  verification_rules: VerificationRule[];
  output_schema?: { field: string; notes?: string }[];
  calibration: {
    tier_distribution: { easy_pct: number; medium_pct: number; hard_pct: number };
    by_tier?: Partial<Record<TierKey, TierStats>>;
    format_split?: string; anchors?: string[]; hard_engines?: string[];
  };
}

export interface VerificationCheck {
  checker: string;
  status: "confirmed" | "failed" | "abstained" | "unavailable";
  note?: string;
}
export interface QA {
  verification?: "confirmed" | "failed" | "unchecked" | "unavailable";
  verifier_version?: number;
  structural_pass?: boolean;
  checks?: VerificationCheck[];
  key_value?: string;
  distractor_archetypes?: Record<string, string>;
  rubric_score?: number;
  lever_scores?: Record<string, number>;
  resist_backsub?: boolean;
  resist_desmos?: boolean;
  verify_pass?: boolean;
  verify_notes?: string[];
  proof?: string;       // signature showing the answer was confirmed as written
  compute?: { answer?: string; wrong?: Record<string, string> }; // arithmetic the writer claims; checked, then removed
  from_bank?: boolean; // served instantly from the vetted item bank (pre-verified)
}

export interface Item {
  item_id: string;
  subsection_id?: string;
  type_tag: string;
  format: Format;
  tier: Tier;
  passage?: string;
  topic?: string;   // R&W: short subject label, used to keep passage topics diverse across batches
  attribution?: string; // R&W: source credit when the passage is a real public-domain text

  stem: string;
  options?: { A?: string; B?: string; C?: string; D?: string };
  optionFigures?: { A?: FigureSpec; B?: FigureSpec; C?: FigureSpec; D?: FigureSpec };
  key: string;
  spr_accepted_forms?: string;
  figure?: FigureSpec;
  rationale?: string;
  qa?: QA;
}

const SPECS_DIR = path.join(process.cwd(), "specs");

export function listSpecPacks(): { id: string; subsection: string; domain: string; test: string; status: string }[] {
  if (!fs.existsSync(SPECS_DIR)) return [];
  return fs.readdirSync(SPECS_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      try {
        const sp = JSON.parse(fs.readFileSync(path.join(SPECS_DIR, f), "utf8")) as SpecPack;
        return { id: sp.meta.id, subsection: sp.meta.subsection, domain: sp.meta.domain, test: sp.meta.test, status: "ready" };
      } catch {
        return { id: f.replace(/\.json$/, ""), subsection: f, domain: "?", test: "Math", status: "invalid" };
      }
    })
    .sort((a, b) => a.domain.localeCompare(b.domain) || a.subsection.localeCompare(b.subsection));
}

export function loadSpecPack(id: string): SpecPack | null {
  if (typeof id !== "string" || !/^[a-z0-9-]{1,100}$/.test(id)) return null;
  const file = path.join(SPECS_DIR, `${id}.json`);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, "utf8")) as SpecPack;
}
