// Spec-agnostic prompt assembler. Turns any SpecPack + params into a generation prompt.
import type { SpecPack, TierKey } from "./specpack";
import { FIGURE_SPEC_PROMPT } from "./figure-spec";
import type { GenConstraints } from "./constraints";
import { exemplarBlock } from "./exemplars";
import { planItems, type Assignment } from "./item-plan";

export type { GenConstraints } from "./constraints";

export interface GenParams {
  count: number;
  plan?: Assignment[];      // what code decided each question must be; drawn from the rulebook when absent
  mc_pct?: number;          // 0-100; default from spec fidelity
  difficulty_mix?: { easy: number; medium: number; hard: number }; // percentages; default from spec
  type_weights?: Record<string, number>; // override tag->weight; default from spec
  include_rationale?: boolean;
  avoid_topics?: string[];  // R&W: subjects already generated (this batch + recent runs) to steer away from
  diversity_seed?: number;  // R&W: rotates which topic domains are foregrounded per chunk so runs don't converge
  constraints?: GenConstraints; // attribute filters (e.g. "every item must have a figure")
  source_passages?: SourcePassage[]; // R&W: real public-domain texts to build items on (1 per item; pairs for cross-text)
  use_exemplars?: boolean; // show original example questions (default true)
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
  "minimum wage studies, price stickiness, used-car markets, gig work, surge pricing",
  "concrete, the Bessemer process, steelmaking, cast iron, Bakelite, glassblowing",
];

// Written from what reviewers used to spot AI-written questions, and from measured real ones:
// about 3 in 4 real passages name someone or something specific, and 7% of wrong choices use an
// absolute word.
const READING_STYLE = `STYLE (what separates real questions from imitations):
- Write about one specific, real, well-documented person, work, place, species or study, and name it. Use only facts you are sure of. Never invent a scholar, a study, a quotation, a finding or a statistic for a real person; if you aren't sure of a detail, leave it out. If the type needs a study you can't name for certain, write "researchers" and keep it plain.
- Do not open with "Economists/Scholars/Historians have long assumed" or build a tidy "but new research overturns it" story. Also avoid "one might assume … however …", "invites a simple reading", "not in X but in Y", and closing with "This history suggests".
- Plain, exact sentences of ordinary length, with one or two facts each. Don't compress many details into one sentence or tack on a final "making …" clause. About one passage in six uses an em dash; none uses more than one pair. No dramatic endings and no lesson at the end.
- Each wrong choice talks about the same subject in the same sober tone and could tempt a careful reader. It fails on one specific point. No absurd or misspelled choices, no person or topic the text never mentions, and avoid absolute words such as "always", "never", "proves", "regardless" and "entirely".
- The right choice doesn't repeat a whole phrase from the text. All four choices have the same grammatical shape, but their lengths vary naturally: the longest is usually about a third longer than the shortest, and it can be any of the four.
- For fill-in questions, print exactly one blank as ______ and don't print any word of the choices next to it.`;
const MATH_STYLE = `STYLE (what separates real questions from imitations):
- State only what is needed, in short plain sentences. No padding such as "in a purchasing scenario", no advice on how to answer, and no invented town or company names.
- Write "The table shows …", never "the table below". If a table, graph or figure is shown, don't repeat what it shows in the text.
- Ask for one thing. No decorative details that the solution doesn't use.
- Choices are bare values or expressions: no "≈", no working, no "None of the above".
- Avoid the most common setups (circular pizza, florist, bakery, bookstore, warehouse stock) and the numbers used in the examples.`;

function topicDiversityBlock(params: GenParams): string {
  const avoid = (params.avoid_topics ?? [])
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 120);
  return [
    ``,
    `# SUBJECTS`,
    `Each passage uses the subject area given with its assignment. Pick a specific example a reader is unlikely to have seen in test prep.`,
    `Assign each item a short "topic" label (3-6 words naming its specific subject, e.g. "Mughal miniature painting" or "the economics of lighthouses").`,
    `BANNED topics — these are overused; do NOT write any passage on, or closely resembling, the following:`,
    ...CLICHE_TOPICS.map((t) => `- ${t}`),
    `Also avoid the generic shape "a single overlooked researcher is finally vindicated" and "nature does X better than humans, here's the lesson."`,
    avoid.length
      ? `ALREADY USED — the engine has recently produced passages on the subjects below. Do NOT repeat or echo any of them; pick clearly different subjects:\n${avoid.map((t) => `  · ${t}`).join("\n")}`
      : ``,
  ].filter(Boolean).join("\n");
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

// Only the assigned types and mistakes are described, so the model has nothing else to pick from.
function assignmentLines(sp: SpecPack, plan: Assignment[], params: GenParams): string[] {
  return plan.map((a, i) => {
    const stats = sp.calibration.by_tier?.[a.tier.toLowerCase() as TierKey];
    const size = stats ? ` ${sp.meta.test === "Math" ? "Question" : "Passage"} length for this difficulty: around ${stats.words.median} words, usually ${stats.words.low}–${stats.words.high}.${a.format === "MC" && stats.choice_words ? ` Choices: around ${stats.choice_words.median} words, usually ${stats.choice_words.low}–${stats.choice_words.high}.` : ""}` : "";
    const steps = stats?.steps_judged ? ` Solving should take about ${Math.max(1, Math.round(stats.steps_judged))} step${Math.round(stats.steps_judged) > 1 ? "s" : ""}.` : "";
    return `Question ${i + 1}: type_tag "${a.type}", tier "${a.tier}", format "${a.format}".${size}${steps}${a.mistakes.length ? ` The three wrong choices come from these mistakes, one each: ${a.mistakes.join(", ")}.` : ""}${a.subject && !params.source_passages?.length && !params.constraints?.keyword ? sp.meta.test === "Math" ? ` Keep the question bare unless its type calls for a real-world setting; if it does, use a plain situation involving ${a.subject}, realistic for the kind of math being done.` : ` Subject: ${a.subject}.` : ""}${a.keyNotLongest === undefined ? "" : a.keyNotLongest ? " The correct choice must not be the longest one." : " Let the correct choice be slightly the longest one."}${a.tier === "Hard" ? sp.meta.test === "Math" ? " Hard means most students miss it: it needs two ideas joined, an unfamiliar form, or letters in place of numbers. If one routine step solves it, it is not Hard." : " Hard means most students miss it: the sentences are dense and precise, and at least two wrong choices are true to part of the text but fail on one detail." : ""}`;
  });
}

export function assemblePrompt(sp: SpecPack, params: GenParams): { system: string; user: string } {
  const plan = params.plan ?? planItems(sp, params.count, { mix: params.difficulty_mix, mc_pct: params.mc_pct, constraints: params.constraints, type_weights: params.type_weights });
  const math = sp.meta.test === "Math";
  const types = sp.type_taxonomy.filter((t) => plan.some((a) => a.type === t.tag));
  const shells = sp.shells.filter((s) => types.some((t) => (t.shell_ref ?? t.tag) === s.tag || t.tag === s.tag));
  const codes = [...new Set(plan.flatMap((a) => a.mistakes))];
  const figures = types.some((t) => (t.figure_pct ?? 0) > 0) || params.constraints?.figure === "required" || !types.length;

  const system = [
    `You are an expert SAT ${sp.meta.test} item writer for the subsection: "${sp.meta.subsection}" (${sp.meta.domain}).`,
    `Generate ORIGINAL, test-faithful items. Never reproduce or lightly reword a published item.`,
    "Provide a concise answer explanation. For each wrong choice include its mistake code in qa.distractor_archetypes. Score each rubric criterion using the named levels.",
    sp.meta.scope_guard ? `Scope guard: ${sp.meta.scope_guard}` : "",
    ``,
    `# DIFFICULTY MODEL`,
    `Use the exact lever names below as keys in qa.lever_scores. Score each item on these levers (0/1/2) and add them up: Easy is at most ${sp.difficulty.score_to_tier.easy_max}, Medium at most ${sp.difficulty.score_to_tier.medium_max}, Hard is higher. The total must land in the assigned tier, so write the item to be that hard; do not adjust the scores to fit.`,
    ...sp.difficulty.levers.map((l) => `- ${l.name}: 0=${l.score_0} | 1=${l.score_1} | 2=${l.score_2}`),
    ``,
    `# ITEM TYPE${types.length > 1 ? "S" : ""}`,
    ...types.map((t) => `- ${t.tag}: ${t.definition}${t.figure_pct ? ` (${t.figure_pct}% of real questions of this type include a figure.)` : ""}`),
    codes.length ? `\n# WRONG-CHOICE MISTAKES (the assignment says which to use)` : "",
    ...codes.map((c) => `- ${c}: ${sp.distractor_archetypes.definitions[c] ?? c}`),
    ``,
    `# SHELLS (build the KEY first, then derive each wrong choice by really making its mistake)`,
    `Where a shell or rule below suggests other mistakes, a different difficulty or a different format, the assignment wins.`,
    ...shells.map((s) =>
      `- [${s.tag}] params: ${s.params ?? "n/a"}\n  stem: ${s.stem_template}\n  KEY: ${s.key}\n  distractors: ${Object.entries(s.distractors).filter(([a]) => !codes.length || codes.includes(a)).map(([a, f]) => `${a}=${f}`).join(" ; ") || "use the mistake definitions above"}`
    ),
    ``,
    `# FIDELITY`,
    ...(sp.fidelity.constraints ?? []).map((c) => `- ${c}`),
    ...(sp.fidelity.passage_source_policy ?? []).map((c) => `- ${c}`),
    ``,
    `# PHRASING (typical question wording; use the ones that fit the assigned type)`,
    ...sp.phrasing_library.map((p) => `- ${p}`),
    sp.skill_boundary_policy?.length ? `\n# SKILL-BOUNDARY POLICY\n${sp.skill_boundary_policy.map((p) => `- ${p}`).join("\n")}` : "",
    sp.avoid_list?.length ? `\n# AVOID\n${sp.avoid_list.map((p) => `- ${p}`).join("\n")}` : "",
    ``,
    `# FORMATTING (REQUIRED)`,
    `- Write ALL math in LaTeX inside $...$ — e.g. $\\frac{2n}{5}=10$, $x^{2}-3x$, $\\sqrt{x}$, $\\leq$, $\\pi r^2$. Never leave bare ^, _, or a/b fractions in prose. Currency stays plain ($5, never $\\$5$).`,
    figures
      ? `- When an item refers to a diagram, graph, table or data display, emit it as a structured "figure" object. Do NOT describe the figure in prose instead.\n${FIGURE_SPEC_PROMPT}`
      : `- Real questions of this type have no figure. Do not add one.`,
    params.use_exemplars === false ? "" : exemplarBlock(sp.meta.id, plan, params.diversity_seed ?? Math.floor(Math.random() * 1000)),
    ``,
    `# SELF-CHECK each item before emitting`,
    ...sp.verification_rules.filter((r) => ["all", "MC", "SPR"].includes(r.applies_to) || plan.some((a) => r.applies_to.includes(a.type))).map((r) => `- (${r.applies_to}) ${r.check}`),
    !math ? (params.source_passages?.length ? sourcePassageBlock(params) : topicDiversityBlock(params)) : "",
  ].filter(Boolean).join("\n");

  const mc = plan.some((a) => a.format === "MC");
  const user = [
    `Generate exactly ${plan.length} item${plan.length === 1 ? "" : "s"} for "${sp.meta.subsection}", in this order. These assignments are fixed:`,
    ...assignmentLines(sp, plan, params),
    ...constraintDirectives(params),
    `${params.include_rationale === false ? "Omit rationale. Otherwise, " : ""}Keep "rationale" SHORT: 1-2 sentences naming the key step and the main trap. Do not write essays — brevity is required for speed.`,
    math
      ? `First plan inside <plan>...</plan>, in at most 200 words per item: pick the numbers, solve the question, then work out what each assigned mistake really gives. Change the numbers there until the four choices are different, sensible values. Then write the JSON using exactly those results.`
      : `First plan inside <plan>...</plan>, in at most 200 words per item: name the real subject and the facts you will use, then the point being tested, then why the right choice is right and the one detail that makes each wrong choice fail. Then write the JSON.`,
    `In the JSON every field is a clean final value with no scratch work. The "key" field is ONLY the answer, in quotes (a letter A–D, or the value for SPR). The "rationale" is 1-2 sentences, with no second thoughts and no mention of choosing or reordering answer positions.`,
    mc && math ? `Put numeric options in ascending order. The correct answer may be in any position, including the smallest or the largest.` : "",
    !math ? READING_STYLE : MATH_STYLE,
    ``,
    !math
      ? `Each item includes a "passage": the reading passage/text (or "Text 1: … Text 2: …" for cross-text), plus a "topic" field (3-6 words naming its specific subject). The stem is the question about it. Honor the assigned subject and the banned and already-used lists above. EVERY item MUST be format "MC" with options A–D and exactly one correct — never SPR. Wrap math/notation in $...$ only if it actually appears; keep plain numbers and currency as plain text.
UNDERLINING (REQUIRED): When the stem refers to a specific marked portion of the passage — e.g. "the underlined sentence", "the underlined portion/phrase/question/lines" — you MUST wrap exactly that portion inside the passage with [U]...[/U] so it renders underlined. Include a [U]...[/U] span if and only if the stem references an underlined portion: exactly ONE such span, covering a grammatically complete unit (a full sentence, clause, or clearly bounded phrase — never the whole passage and never a single isolated word). The text inside [U]...[/U] must appear verbatim in the passage prose (do not duplicate it). Rarely, if a stem instead refers to a "bolded" portion, use [B]...[/B] the same way.`
      : `Do NOT wrap standalone plain integers, units, or currency in $...$ — only wrap genuine math (fractions, exponents, variables, equations, symbols).
ARITHMETIC (REQUIRED for numeric answers): in "qa.compute" give the calculation behind the answer and behind each numeric wrong choice, as plain arithmetic using only numbers, + - * / ^ ( ), sqrt() and pi, e.g. {"answer": "(45-5)/4", "wrong": {"A": "45/4"}}. A program evaluates these and rejects the item if any result differs from the printed value. Leave out any that aren't plain numbers.`,
    sp.meta.id === "rw-command-of-evidence" && plan.some((a) => a.type.startsWith("quantitative"))
      ? `QUANTITATIVE ITEMS (type_tag beginning "quantitative-"): you MUST emit a structured "figure" — a data display the app renders — and must NOT describe the data only in prose. Use a "table", a single or grouped "data_plot" bar chart, or a "line" graph (for grouped bars / multiple lines use "categories" + "series"). Give the figure a "title". The KEY must be literally true of the numbers in the figure. Numbers cited in the options must match the figure exactly unless misreading it is the assigned mistake. Do NOT add [U]...[/U] underlining to the passage.`
      : "",
    ``,
    `After the plan, return a JSON array. Each element:`,
    `{ "item_id": "${sp.meta.item_code_prefix ?? "ITEM"}-NNN", "type_tag", "format": "MC"|"SPR", "tier": "Easy"|"Medium"|"Hard",`,
    !math ? ` "passage" (the reading text), "topic" (3-6 word subject label), ${params.source_passages?.length ? `"attribution" (the provided source credit line), ` : ``}"stem" (the question),` : ` "stem" (LaTeX in $...$ for math),`,
    ` "options": {"A","B","C","D"} (omit for SPR), "figure": {figure object} (only if needed),`,
    ` "optionFigures": {"A":{figure},...} (only for "which graph/figure?" items), "key": letter or value, "spr_accepted_forms" (SPR only),`,
    ` "rationale" (1-2 sentences), "qa": { "key_value", "distractor_archetypes": {"<letter>": "KEY"${codes.map((c) => `|"${c}"`).join("")}, ...}, "lever_scores"${math ? `, "compute"` : ""} } }`,
    `Nothing after the JSON array, and no markdown.`,
  ].filter(Boolean).join("\n");

  return { system, user };
}

// Turns active attribute filters into explicit, enforceable prompt directives.
function constraintDirectives(params: GenParams): string[] {
  const c = params.constraints;
  if (!c) return [];
  const out: string[] = [];
  if (c.figure === "required") {
    out.push(`HARD CONSTRAINT — IMAGES: EVERY one of the ${params.count} items MUST include an image. Build each item around a diagram, graph, data table, plot, or number line and emit the corresponding "figure" object (or, for "which graph/figure best represents…?" items, emit "optionFigures" with a figure per choice). Do NOT emit any item without a "figure" or "optionFigures". Choose item types and shells that naturally support a visual.`);
  }
  if (c.keyword?.trim()) {
    out.push(`CONTEXT STEER: Where it fits naturally, set each item's scenario/context (or, for Reading & Writing, the passage topic) around: "${c.keyword.trim()}". Keep it test-faithful — do not force it where it would distort the skill being tested.`);
  }
  return out;
}
