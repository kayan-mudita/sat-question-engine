// Spec-agnostic prompt assembler. Turns any SpecPack + params into a generation prompt.
import type { SpecPack } from "./specpack";
import { FIGURE_SPEC_PROMPT } from "./figure-spec";

const VISUAL_DOMAINS = ["Geometry and Trigonometry", "Problem-Solving and Data Analysis"];

export interface GenParams {
  count: number;
  mc_pct?: number;          // 0-100; default from spec fidelity
  difficulty_mix?: { easy: number; medium: number; hard: number }; // percentages; default from spec
  type_weights?: Record<string, number>; // override tag->weight; default from spec
  include_rationale?: boolean;
}

function pct(s: string): { easy: number; medium: number; hard: number } | null {
  const m = s.match(/(\d+)\D+(\d+)\D+(\d+)/);
  if (!m) return null;
  return { easy: +m[1], medium: +m[2], hard: +m[3] };
}

export function defaultMix(sp: SpecPack) {
  return pct(sp.fidelity.difficulty_mix) ?? { easy: 25, medium: 50, hard: 25 };
}

export function assemblePrompt(sp: SpecPack, params: GenParams): { system: string; user: string } {
  const mix = params.difficulty_mix ?? defaultMix(sp);
  const mcPct = params.mc_pct ?? mcFromRatio(sp.fidelity.mc_spr_ratio);
  const weights = params.type_weights ?? Object.fromEntries(sp.type_taxonomy.map((t) => [t.tag, t.weight_pct]));

  const system = [
    `You are an expert SAT ${sp.meta.test} item writer for the subsection: "${sp.meta.subsection}" (${sp.meta.domain}).`,
    `Generate ORIGINAL, test-faithful items. Never reproduce real published items. Vary shell parameters.`,
    sp.meta.scope_guard ? `Scope guard: ${sp.meta.scope_guard}` : "",
    ``,
    `# DIFFICULTY MODEL`,
    `Tier bands (College Board p-value): Easy ${sp.difficulty.tier_bands.easy}; Medium ${sp.difficulty.tier_bands.medium}; Hard ${sp.difficulty.tier_bands.hard}.`,
    `Score each item on these levers (0/1/2), sum, map to tier (Easy<=${sp.difficulty.score_to_tier.easy_max}, Medium<=${sp.difficulty.score_to_tier.medium_max}, else Hard):`,
    ...sp.difficulty.levers.map((l) => `- ${l.name}: 0=${l.score_0} | 1=${l.score_1} | 2=${l.score_2}`),
    sp.difficulty.overrides?.length ? `Overrides: ${sp.difficulty.overrides.map((o) => `${o.condition} => ${o.action}`).join("; ")}` : "",
    ``,
    `# ITEM TYPES (sample faithfully to weights)`,
    ...sp.type_taxonomy.map((t) => `- ${t.tag} (${weights[t.tag] ?? t.weight_pct}%): ${t.definition}`),
    ``,
    `# DISTRACTOR ARCHETYPES`,
    ...Object.entries(sp.distractor_archetypes.definitions).map(([k, v]) => `- ${k}: ${v}`),
    `Per-tier archetype mix — Easy: ${JSON.stringify(sp.distractor_archetypes.per_tier_proportions.easy)}; Medium: ${JSON.stringify(sp.distractor_archetypes.per_tier_proportions.medium)}; Hard: ${JSON.stringify(sp.distractor_archetypes.per_tier_proportions.hard)}.`,
    sp.distractor_archetypes.design_implication ? `Design implication: ${sp.distractor_archetypes.design_implication}` : "",
    ``,
    `# SHELLS (build KEY first, then derive each distractor from its labeled error path)`,
    ...sp.shells.map((s) =>
      `- [${s.tag}] formats ${s.formats.join("/")}; params: ${s.params ?? "n/a"}\n  stem: ${s.stem_template}\n  KEY: ${s.key}\n  distractors: ${Object.entries(s.distractors).map(([a, f]) => `${a}=${f}`).join(" ; ")}`
    ),
    ``,
    `# FIDELITY`,
    `MC:SPR ${sp.fidelity.mc_spr_ratio}; difficulty E:M:H ${sp.fidelity.difficulty_mix}.`,
    sp.fidelity.spr_placement ? `SPR placement: ${sp.fidelity.spr_placement}` : "",
    ...(sp.fidelity.constraints ?? []).map((c) => `- ${c}`),
    ``,
    `# PHRASING (use these house phrasings; vary nouns/numbers only)`,
    ...sp.phrasing_library.map((p) => `- ${p}`),
    sp.skill_boundary_policy?.length ? `\n# SKILL-BOUNDARY POLICY\n${sp.skill_boundary_policy.map((p) => `- ${p}`).join("\n")}` : "",
    sp.avoid_list?.length ? `\n# AVOID\n${sp.avoid_list.map((p) => `- ${p}`).join("\n")}` : "",
    ``,
    `# FORMATTING (REQUIRED)`,
    `- Write ALL math in LaTeX inside $...$ — e.g. $\\frac{2n}{5}=10$, $x^{2}-3x$, $\\sqrt{x}$, $\\leq$, $\\pi r^2$. Never leave bare ^, _, or a/b fractions in prose. Currency stays plain ($5, never $\\$5$).`,
    VISUAL_DOMAINS.includes(sp.meta.domain)
      ? `- This is a VISUAL subsection. Emit a structured "figure" for every item that references a diagram, graph, table, or data display (most items here). Do NOT describe the figure in prose — emit the figure object.`
      : `- Emit a "figure" object ONLY when an item genuinely needs a diagram/graph/number line.`,
    FIGURE_SPEC_PROMPT,
    ``,
    `# SELF-CHECK each item before emitting`,
    ...sp.verification_rules.map((r) => `- (${r.applies_to}) ${r.check}`),
  ].filter(Boolean).join("\n");

  const targetEasy = Math.round((mix.easy / 100) * params.count);
  const targetHard = Math.round((mix.hard / 100) * params.count);
  const targetMed = params.count - targetEasy - targetHard;
  const targetMC = Math.round(((mcPct ?? 70) / 100) * params.count);

  const user = [
    `Generate exactly ${params.count} items for "${sp.meta.subsection}".`,
    `Target tier counts: Easy ${targetEasy}, Medium ${targetMed}, Hard ${targetHard}.`,
    `Target formats: about ${targetMC} MC, ${params.count - targetMC} SPR (cluster SPR in Medium per spec).`,
    `Spread item types per the weights above.`,
    `Keep "rationale" SHORT: 1-2 sentences naming the key step and the main trap. Do not write essays — brevity is required for speed.`,
    ``,
    sp.meta.test === "Reading and Writing"
      ? `Each item includes a "passage": the reading passage/text (or "Text 1: … Text 2: …" for cross-text). The stem is the question about it. EVERY item MUST be format "MC" with options A–D and exactly one correct — never SPR. Wrap math/notation in $...$ only if it actually appears; keep plain numbers and currency as plain text.`
      : `Do NOT wrap standalone plain integers, units, or currency in $...$ — only wrap genuine math (fractions, exponents, variables, equations, symbols).`,
    ``,
    `Return ONLY a JSON array. Each element:`,
    `{ "item_id": "${sp.meta.item_code_prefix ?? "ITEM"}-NNN", "type_tag", "format": "MC"|"SPR", "tier": "Easy"|"Medium"|"Hard",`,
    sp.meta.test === "Reading and Writing" ? ` "passage" (the reading text), "stem" (the question),` : ` "stem" (LaTeX in $...$ for math),`,
    ` "options": {"A","B","C","D"} (omit for SPR), "figure": {figure object} (only if needed),`,
    ` "optionFigures": {"A":{figure},...} (only for "which graph/figure?" items), "key": letter or value, "spr_accepted_forms" (SPR only),`,
    ` "rationale" (1-2 sentences), "qa": { "key_value", "distractor_archetypes": {"A":"KEY"|"PU"|"AC"|"OO"|"OC",...}, "rubric_score", "lever_scores", "resist_backsub", "resist_desmos" } }`,
    `No markdown, no prose outside the JSON array.`,
  ].filter(Boolean).join("\n");

  return { system, user };
}

function mcFromRatio(ratio: string): number {
  const m = ratio.match(/(\d+)\s*:\s*(\d+)/);
  if (!m) return 70;
  const a = +m[1], b = +m[2];
  return Math.round((a / (a + b)) * 100);
}
