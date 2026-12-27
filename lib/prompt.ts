// Spec-agnostic prompt assembler. Turns any SpecPack + params into a generation prompt.
import type { SpecPack } from "./specpack";
import { FIGURE_SPEC_PROMPT } from "./figure-spec";
import type { GenConstraints } from "./constraints";
import { exemplarBlock, readingStats } from "./exemplars";
import { allocateCounts } from "./generation-plan";

export type { GenConstraints } from "./constraints";

const VISUAL_DOMAINS = ["Geometry and Trigonometry", "Problem-Solving and Data Analysis"];

export interface GenParams {
  count: number;
  mc_pct?: number;          // 0-100; default from spec fidelity
  difficulty_mix?: { easy: number; medium: number; hard: number }; // percentages; default from spec
  type_weights?: Record<string, number>; // override tag->weight; default from spec
  include_rationale?: boolean;
  avoid_topics?: string[];  // R&W: subjects already generated (this batch + recent runs) to steer away from
  diversity_seed?: number;  // R&W: rotates which topic domains are foregrounded per chunk so runs don't converge
  constraints?: GenConstraints; // attribute filters (e.g. "every item must have a figure")
  source_passages?: SourcePassage[]; // R&W: real public-domain texts to build items on (1 per item; pairs for cross-text)
  use_exemplars?: boolean; // few-shot the generator with real CB items from the corpus (default true when a bank exists)
}

// A real public-domain passage (single text) or a themed pair (cross-text), with its credit line.
export interface SourcePassage {
  text?: string;           // single-text item
  text1?: string;          // cross-text: first text
  text2?: string;          // cross-text: second text
  attribution: string;     // combined credit line shown under the passage
}

// Subjects LLMs reflexively reach for when asked to write an SAT-style passage. Every
// one of these has appeared in our output dozens of times; hard-banning them forces the
// model off its attractors and into genuinely fresh subject matter.
const CLICHE_TOPICS = [
  "bioluminescence / glowing organisms (fireflies, jellyfish, anglerfish, dinoflagellates)",
  "octopus or cephalopod intelligence / camouflage",
  "tardigrades / water bears",
  "the mycorrhizal 'wood wide web' / fungal networks between trees",
  "honeybee waggle dance / colony collapse",
  "the human gut microbiome",
  "urban heat islands",
  "coral reef bleaching",
  "migratory bird navigation via magnetoreception",
  "the discovery of a famous fossil or a single charismatic dinosaur",
  "a lone heroic scientist finally getting recognition (e.g., a overlooked woman astronomer/chemist)",
  "the benefits of urban green space / community gardens",
  "spider silk as a wonder-material",
  "slime mold solving mazes",
  "the placebo effect",
  "how a specific Indigenous practice was 'rediscovered' by Western science",
];

// A deliberately wide palette spanning the genres and disciplines the real R&W section
// samples. Each chunk foregrounds a rotating slice (seeded) so successive batches explore
// different regions of the space instead of clustering.
const TOPIC_DOMAINS = [
  "literary fiction (contemporary, global authors)",
  "literary fiction (19th-century, in translation)",
  "poetry and the craft of a specific poet",
  "drama / theater history",
  "art history and a specific movement, medium, or artist",
  "music history, theory, or a specific genre's evolution",
  "architecture and urban design",
  "archaeology of a specific non-obvious site or culture",
  "cultural anthropology / a specific ethnographic study",
  "linguistics and how a language or writing system works",
  "philosophy and a specific thinker's argument",
  "political theory and questions of governance",
  "economics and a counterintuitive market or labor finding",
  "sociology of a specific institution or social trend",
  "psychology and cognition (beyond the placebo effect)",
  "history of a specific social or political movement",
  "history of technology and a specific invention's adoption",
  "materials science and engineering",
  "astronomy, cosmology, and planetary science",
  "geology, oceanography, and earth systems",
  "chemistry and a specific reaction, material, or discovery",
  "mathematics history or a specific concept's development",
  "computer science, algorithms, and information theory",
  "medicine and the history of a specific treatment",
  "ecology of a specific, lesser-known ecosystem",
  "evolutionary biology beyond charismatic megafauna",
  "agriculture, food systems, and culinary history",
  "law and a specific legal principle or landmark case",
  "journalism, media, and how information spreads",
  "sports science or the history of a specific sport",
  "geography and how a specific place shapes its people",
  "the history of a specific everyday object or material",
];

// Deterministic per-seed shuffle (mulberry32) so a given seed always foregrounds the
// same domains, but different seeds spread across the palette.
function seededDomains(seed: number, n: number): string[] {
  let s = (seed >>> 0) || 1;
  const rand = () => {
    s |= 0; s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pool = [...TOPIC_DOMAINS];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, n);
}

function topicDiversityBlock(params: GenParams): string {
  const foreground = seededDomains(params.diversity_seed ?? 1, 8);
  const avoid = (params.avoid_topics ?? [])
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 120);
  return [
    ``,
    `# TOPIC DIVERSITY (CRITICAL — passages must not feel repetitive)`,
    `Each passage must be about a DISTINCT subject. No two items in this batch may share a topic, and within one batch do not draw two passages from the same narrow field (e.g. not two about marine biology).`,
    `Assign each item a short "topic" label (3-6 words naming its specific subject, e.g. "Mughal miniature painting" or "the economics of lighthouses").`,
    `BANNED topics — these are overused; do NOT write any passage on, or closely resembling, the following:`,
    ...CLICHE_TOPICS.map((t) => `- ${t}`),
    `Also avoid the generic shape "a single overlooked researcher is finally vindicated" and "nature does X better than humans, here's the lesson."`,
    `For THIS batch, prioritize drawing subjects from these areas (one passage each where possible, and feel free to go further afield):`,
    ...foreground.map((d) => `- ${d}`),
    avoid.length
      ? `ALREADY USED — the engine has recently produced passages on the subjects below. Do NOT repeat or echo any of them; pick clearly different subjects:\n${avoid.map((t) => `  · ${t}`).join("\n")}`
      : ``,
  ].filter(Boolean).join("\n");
}

function pct(s: string): { easy: number; medium: number; hard: number } | null {
  const m = s.match(/(\d+)\D+(\d+)\D+(\d+)/);
  if (!m) return null;
  return { easy: +m[1], medium: +m[2], hard: +m[3] };
}

export function defaultMix(sp: SpecPack) {
  return pct(sp.fidelity.difficulty_mix) ?? { easy: 25, medium: 50, hard: 25 };
}

// When real public-domain passages are supplied, the model must build its questions ON
// those texts rather than inventing new ones.
function sourcePassageBlock(params: GenParams): string {
  const passages = params.source_passages ?? [];
  const isPair = passages.some((p) => p.text1 && p.text2);
  const lines: string[] = [
    ``,
    `# SOURCE PASSAGES (REQUIRED — use these real texts; do NOT invent passages)`,
    `You are given ${passages.length} real public-domain ${isPair ? "text pairs" : "passages"}, one per item, in order. For item k, build the question on passage #k.`,
    `Rules:`,
    `- Use the provided text as the item's "passage". You MAY trim it to SAT length (~25–150 words) and lightly smooth wording for clarity, but stay faithful: do NOT add facts, claims, or events not present in the source.`,
    `- Set each item's "attribution" field to EXACTLY the provided credit line for that passage. Set "topic" to the work's title.`,
    isPair
      ? `- These are cross-text items: put both texts in "passage" formatted as "Text 1: …\\n\\nText 2: …", and write a question comparing/relating them per the spec.`
      : `- Write the stem and four options per the subsection spec, answerable from the passage alone.`,
    `- The passages are already topically diverse; keep each item's question tied to its own passage.`,
    `- Do NOT add [U]...[/U] underlining unless the stem explicitly asks about "the underlined …" portion. For main-idea, meaning-as-used, inference, and similar questions, leave the passage unmarked.`,
    ``,
    ...passages.map((p, i) =>
      isPair
        ? `Passage #${i + 1} [${p.attribution}]\n  Text 1: ${p.text1}\n  Text 2: ${p.text2}`
        : `Passage #${i + 1} [${p.attribution}]\n  ${p.text}`
    ),
  ];
  return lines.join("\n");
}

export function assemblePrompt(sp: SpecPack, params: GenParams): { system: string; user: string } {
  const mix = params.difficulty_mix ?? defaultMix(sp);
  const mcPct = params.mc_pct ?? mcFromRatio(sp.fidelity.mc_spr_ratio);
  const weights = params.type_weights ?? Object.fromEntries(sp.type_taxonomy.map((t) => [t.tag, t.weight_pct]));

  const lengths=readingStats(sp.meta.id);
  const system = [
    `You are an expert SAT ${sp.meta.test} item writer for the subsection: "${sp.meta.subsection}" (${sp.meta.domain}).`,
    `Generate ORIGINAL, test-faithful items. Never reproduce real published items. Vary shell parameters.`,
    lengths?"Use a 25–150 word passage. For this skill the local reference median is "+lengths.median+" words across "+lengths.n+" examples (range "+lengths.min+"–"+lengths.max+"). Aim near that skill median. Develop relevant evidence, not filler. Count paired passages together.":"",
    "Provide a concise answer explanation. For each wrong choice include its error pattern in qa.distractor_archetypes. Score each rubric criterion using the named levels.",
    sp.meta.scope_guard ? `Scope guard: ${sp.meta.scope_guard}` : "",
    ``,
    `# DIFFICULTY MODEL`,
    `Tier bands (College Board p-value): Easy ${sp.difficulty.tier_bands.easy}; Medium ${sp.difficulty.tier_bands.medium}; Hard ${sp.difficulty.tier_bands.hard}.`,
    `Use the exact lever names below as keys in qa.lever_scores. Score each item on these levers (0/1/2), sum, map to tier (Easy<=${sp.difficulty.score_to_tier.easy_max}, Medium<=${sp.difficulty.score_to_tier.medium_max}, else Hard):`,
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
    params.use_exemplars === false ? "" : exemplarBlock(sp.meta.id),
    ``,
    `# SELF-CHECK each item before emitting`,
    ...sp.verification_rules.map((r) => `- (${r.applies_to}) ${r.check}`),
    sp.meta.test === "Reading and Writing"
      ? (params.source_passages?.length ? sourcePassageBlock(params) : topicDiversityBlock(params))
      : "",
  ].filter(Boolean).join("\n");

  const c = params.constraints;
  // Tier filter: when set, generate only the allowed tiers (overrides the difficulty mix).
  const tierMix = c?.tiers?.length
    ? { easy: c.tiers.includes("Easy") ? 1 : 0, medium: c.tiers.includes("Medium") ? 1 : 0, hard: c.tiers.includes("Hard") ? 1 : 0 }
    : mix;
  const [targetEasy, targetMed, targetHard] = allocateCounts(params.count, [tierMix.easy, tierMix.medium, tierMix.hard]);
  // Format filter: when restricted to a single format, force the whole batch to it.
  const mcOnly = c?.formats?.length === 1 && c.formats[0] === "MC";
  const sprOnly = c?.formats?.length === 1 && c.formats[0] === "SPR";
  const targetMC = mcOnly ? params.count : sprOnly ? 0 : allocateCounts(params.count, [mcPct ?? 70, 100 - (mcPct ?? 70)])[0];

  const user = [
    `Generate exactly ${params.count} items for "${sp.meta.subsection}".`,
    `Target tier counts: Easy ${targetEasy}, Medium ${targetMed}, Hard ${targetHard}.`,
    `Target formats: about ${targetMC} MC, ${params.count - targetMC} SPR (cluster SPR in Medium per spec).`,
    `Spread item types per the weights above.`,
    ...constraintDirectives(sp, params),
    `${params.include_rationale === false ? "Omit rationale. Otherwise, " : ""}Keep "rationale" SHORT: 1-2 sentences naming the key step and the main trap. Do not write essays — brevity is required for speed.`,
    `Do ALL working silently before you emit anything; every field must be a clean final value with NO scratch work. The "key" field is ONLY the answer (a letter A–D, or the numeric value for SPR). The "rationale" is a clean 1-2 sentence explanation — it must NOT contain step-by-step computation, alternative attempts, self-corrections, or words like "wait", "let me", "re-engineer", "reorder", "suppress". Never mention choosing/reordering answer positions. If you realize a value is wrong, fix it silently and emit only the corrected final item.`,
    `ANSWER-POSITION BALANCE (MC with numeric options): keep the four options in ascending order (SAT convention), but choose the distractors so the correct answer does NOT always sit at one end. Do not make all three distractors smaller than the key (which forces the answer to option D) or all larger (which forces option A) — pick error-path values that STRADDLE the correct answer, some below and some above it, so the key falls at a varied position. Distractors must still be genuine, plausible miscomputations, not arbitrary padding.`,
    ``,
    sp.meta.test === "Reading and Writing"
      ? `Each item includes a "passage": the reading passage/text (or "Text 1: … Text 2: …" for cross-text), plus a "topic" field (3-6 words naming its specific subject). The stem is the question about it. EVERY passage in this batch must be a DISTINCT subject from a different field — honor the TOPIC DIVERSITY section above, including its banned list and already-used list. EVERY item MUST be format "MC" with options A–D and exactly one correct — never SPR. Wrap math/notation in $...$ only if it actually appears; keep plain numbers and currency as plain text.
UNDERLINING (REQUIRED): When the stem refers to a specific marked portion of the passage — e.g. "the underlined sentence", "the underlined portion/phrase/question/lines" — you MUST wrap exactly that portion inside the passage with [U]...[/U] so it renders underlined. Include a [U]...[/U] span if and only if the stem references an underlined portion: exactly ONE such span, covering a grammatically complete unit (a full sentence, clause, or clearly bounded phrase — never the whole passage and never a single isolated word). The text inside [U]...[/U] must appear verbatim in the passage prose (do not duplicate it). Rarely, if a stem instead refers to a "bolded" portion, use [B]...[/B] the same way.`
      : `Do NOT wrap standalone plain integers, units, or currency in $...$ — only wrap genuine math (fractions, exponents, variables, equations, symbols).`,
    sp.meta.id === "rw-command-of-evidence"
      ? `QUANTITATIVE ITEMS (type_tag beginning "quantitative-"): you MUST emit a structured "figure" — a data display the app renders — and must NOT describe the data only in prose. Use a "table", a single or grouped "data_plot" bar chart, or a "line" graph (for grouped bars / multiple lines use "categories" + "series"). Give the figure a "title". Then build the four options as readings of THAT figure: the KEY must state a value, trend, or comparison that is literally true of the numbers you put in the figure, and every distractor must misread the same figure (wrong target, wrong direction, or wrong magnitude). Numbers cited in the options must match the figure exactly. Do NOT add [U]...[/U] underlining to the passage.`
      : "",
    ``,
    `Return ONLY a JSON array. Each element:`,
    `{ "item_id": "${sp.meta.item_code_prefix ?? "ITEM"}-NNN", "type_tag", "format": "MC"|"SPR", "tier": "Easy"|"Medium"|"Hard",`,
    sp.meta.test === "Reading and Writing" ? ` "passage" (the reading text), "topic" (3-6 word subject label), ${params.source_passages?.length ? `"attribution" (the provided source credit line), ` : ``}"stem" (the question),` : ` "stem" (LaTeX in $...$ for math),`,
    ` "options": {"A","B","C","D"} (omit for SPR), "figure": {figure object} (only if needed),`,
    ` "optionFigures": {"A":{figure},...} (only for "which graph/figure?" items), "key": letter or value, "spr_accepted_forms" (SPR only),`,
    ` "rationale" (1-2 sentences), "qa": { "key_value", "distractor_archetypes": {"A":"KEY"|"PU"|"AC"|"OO"|"OC",...}, "rubric_score", "lever_scores", "resist_backsub", "resist_desmos" } }`,
    `No markdown, no prose outside the JSON array.`,
  ].filter(Boolean).join("\n");

  return { system, user };
}

// Turns active attribute filters into explicit, enforceable prompt directives.
function constraintDirectives(sp: SpecPack, params: GenParams): string[] {
  const c = params.constraints;
  if (!c) return [];
  const out: string[] = [];
  if (c.figure === "required") {
    out.push(`HARD CONSTRAINT — IMAGES: EVERY one of the ${params.count} items MUST include an image. Build each item around a diagram, graph, data table, plot, or number line and emit the corresponding "figure" object (or, for "which graph/figure best represents…?" items, emit "optionFigures" with a figure per choice). Do NOT emit any item without a "figure" or "optionFigures". Choose item types and shells that naturally support a visual.`);
  }
  if (c.formats?.length === 1) {
    const f = c.formats[0];
    out.push(f === "MC"
      ? `HARD CONSTRAINT — FORMAT: EVERY item MUST be multiple-choice (format "MC") with options A–D and exactly one correct answer. Do NOT emit any SPR/grid-in items.`
      : `HARD CONSTRAINT — FORMAT: EVERY item MUST be student-produced-response (format "SPR", grid-in) with a numeric answer. Do NOT emit any MC items or options.`);
  }
  if (c.tiers?.length && c.tiers.length < 3) {
    out.push(`HARD CONSTRAINT — DIFFICULTY: Generate ONLY items at these tiers: ${c.tiers.join(", ")}. Do NOT emit items at any other tier.`);
  }
  if (c.type_tags?.length) {
    const valid = sp.type_taxonomy.map((t) => t.tag);
    const wanted = c.type_tags.filter((t) => valid.includes(t));
    if (wanted.length) {
      out.push(`HARD CONSTRAINT — ITEM TYPES: Generate ONLY items whose "type_tag" is one of: ${wanted.join(", ")}. Do NOT use any other item type.`);
    }
  }
  if (c.keyword?.trim()) {
    out.push(`CONTEXT STEER: Where it fits naturally, set each item's scenario/context (or, for Reading & Writing, the passage topic) around: "${c.keyword.trim()}". Keep it test-faithful — do not force it where it would distort the skill being tested.`);
  }
  return out;
}

function mcFromRatio(ratio: string): number {
  const m = ratio.match(/(\d+)\s*:\s*(\d+)/);
  if (!m) return 70;
  const a = +m[1], b = +m[2];
  return Math.round((a / (a + b)) * 100);
}
