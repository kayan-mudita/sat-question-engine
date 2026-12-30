import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { resetMemory } from "./memory";
import { followsPlan, getTally, keyStandsOut, mistakeWeights, planItems, recordTally, type Assignment } from "../lib/item-plan";
import { listSpecPacks, loadSpecPack, type Item, type Tier, type TierKey } from "../lib/specpack";
import { assemblePrompt } from "../lib/prompt";
import { computeErrors } from "../lib/compute";
import { randomizeAnswerKey } from "../lib/answer-balance";
import { solveBlind } from "../lib/mathjudge";
import { judgeRWAnswer } from "../lib/rwjudge";
import { buildCopyIndex, findCopy, prepare } from "../lib/near-copy";
import { proven, withProof } from "../lib/confirmation";
import { studentReady } from "../lib/item-validation";
import { answerChecks, blankErrors } from "../lib/verify";
import { geometryErrors } from "../lib/figverify";
import { generateItems, normalizeReply } from "../lib/generation";
import { extractJSONArray, generateJSON } from "../lib/anthropic";
import { saveBank } from "../lib/store";
import { quizToken } from "../lib/quiz-access";
import { GET as QUIZ } from "../app/api/quiz/route";
import { POST as EXPORT } from "../app/api/export/route";

const models = vi.hoisted(() => ({ writer: "writer", judge: "judge" }));
vi.mock("../lib/auth", () => ({ editorSession: async () => ({ org: "tenant", user: "user", role: "owner", limit: 100 }) }));
vi.mock("../lib/anthropic", async (original) => ({ ...await original<typeof import("../lib/anthropic")>(), hasKey: () => true,
  get GEN_MODEL() { return models.writer; }, get JUDGE_MODEL() { return models.judge; }, generateJSON: vi.fn() }));
beforeEach(() => { resetMemory(); vi.clearAllMocks(); models.judge = "judge"; vi.stubEnv("AUTH_SECRET", "test-only-secret-32-characters-long"); });
afterEach(() => vi.unstubAllEnvs());

const packs = listSpecPacks().map((s) => loadSpecPack(s.id)!);
const seeded = (n = 7) => () => (n = (n * 16807) % 2147483647) / 2147483647;
const mc = (stem: string, options: string[], key: string, extra: Partial<Item> = {}): Item => ({ item_id: "q", type_tag: "x", tier: "Medium", format: "MC", stem,
  options: Object.fromEntries(options.map((o, i) => ["ABCD"[i], o])), key, ...extra });

// --- Code picks type, difficulty, format and mistakes ---
it("draws question types close to their real share", () => {
  const sp = loadSpecPack("rw-transitions")!, n = 4000;
  const plan = planItems(sp, n, { random: seeded(), constraints: { tiers: ["Medium"] } });
  const real = Object.fromEntries(sp.type_taxonomy.map((t) => [t.tag, t.counts?.medium.MC ?? 0]));
  const sum = Object.values(real).reduce((a, b) => a + b, 0);
  for (const [tag, c] of Object.entries(real)) expect(Math.abs(plan.filter((p) => p.type === tag).length / n - c / sum)).toBeLessThan(.03);
});
it("only gives typed answers to types that have had them", () => {
  for (const sp of packs) {
    const typed = sp.type_taxonomy.filter((t) => ["easy", "medium", "hard"].some((x) => t.counts?.[x as TierKey].SPR)).map((t) => t.tag);
    if (!typed.length) continue;
    for (const tier of ["Easy", "Medium", "Hard"] as Tier[])
      for (const p of planItems(sp, 40, { random: seeded(), mc_pct: 0, constraints: { tiers: [tier], formats: ["SPR"] } })) if (p.format === "SPR") expect(typed).toContain(p.type);
  }
});
it("reads answers the AI wrote as numbers or lists", () => {
  expect(normalizeReply({ key: 6, spr_accepted_forms: ["6", 6.0] })).toEqual({ key: "6", spr_accepted_forms: "6; 6" });
  expect(normalizeReply({ key: "A", options: { A: 3, B: "4" } })).toEqual({ key: "A", options: { A: "3", B: "4" } });
  expect(normalizeReply(null)).toBeNull();
});
it("only plans types and mistakes that the rulebook has, and never typed reading answers", () => {
  for (const sp of packs) for (const a of planItems(sp, 60, { random: seeded(11) })) {
    const entry = sp.type_taxonomy.find((t) => t.tag === a.type)!;
    const cell = entry.counts?.[a.tier.toLowerCase() as TierKey];
    expect((cell?.MC ?? 0) + (cell?.SPR ?? 0), `${sp.meta.id} ${a.type} ${a.tier}`).toBeGreaterThan(0);
    expect(a.mistakes).toHaveLength(a.format === "MC" ? 3 : 0);
    for (const m of a.mistakes) expect(sp.distractor_archetypes.definitions).toHaveProperty(m);
    if (sp.meta.test === "Reading and Writing") expect(a.format).toBe("MC");
  }
});
it("honors a teacher's choices and leans away from types already given", async () => {
  const sp = loadSpecPack("rw-transitions")!, only = sp.type_taxonomy.find((t) => t.counts?.hard.MC)!.tag;
  expect(planItems(sp, 5, { constraints: { tiers: ["Hard"], type_tags: [only] } }).every((p) => p.type === only && p.tier === "Hard")).toBe(true);
  await recordTally("tenant", sp.meta.id, Array.from({ length: 200 }, () => mc("", [], "A", { type_tag: "contrast" })));
  const tally = await getTally("tenant", sp.meta.id);
  expect(tally["Medium|MC"].contrast).toBe(200);
  const share = (t?: typeof tally) => { const random = seeded(); return Array.from({ length: 800 }, () => planItems(sp, 1, { random, tally: t, constraints: { tiers: ["Medium"] } })[0]).filter((p) => p.type === "contrast").length; };
  expect(share(tally)).toBeLessThan(share() * .6);
});
it("tells the writer its assignment, and drops questions that ignore it", async () => {
  const sp = loadSpecPack("alg-linear-eq-one-var")!;
  const plan: Assignment[] = [{ type: "solve-basic", tier: "Medium", format: "MC", mistakes: ["PU", "OO", "AC"] }];
  const { system, user } = assemblePrompt(sp, { count: 1, plan });
  expect(system + user).toContain("solve-basic");
  const labels = (m: Record<string, string>) => mc("What value of $x$ satisfies $x+1=3$?", ["1", "2", "3", "4"], "B", { type_tag: "solve-basic", qa: { distractor_archetypes: m } });
  expect(followsPlan(labels({ A: "PU", C: "OO", D: "AC" }), plan[0])).toBe(true);
  expect(followsPlan(labels({ A: "PU", C: "OO", D: "OC" }), plan[0])).toBe(true);
  expect(followsPlan(labels({ A: "OC", C: "OC", D: "AC" }), plan[0])).toBe(false);
  for (const change of [{ type_tag: "word-setup" }, { tier: "Hard" as Tier }]) {
    vi.mocked(generateJSON).mockResolvedValue(JSON.stringify([{ ...labels({}), ...change }]));
    expect(await generateItems(sp, { count: 1, plan })).toHaveLength(0);
  }
  vi.mocked(generateJSON).mockResolvedValue(JSON.stringify([labels({})]));
  const [made] = await generateItems(sp, { count: 1, plan });
  expect(made.qa?.verification).toBe("confirmed");
});
it("has usable mistake odds for every type at every difficulty", () => {
  for (const sp of packs) for (const t of sp.type_taxonomy) for (const tier of ["Easy", "Medium", "Hard"] as const)
    expect(Object.values(mistakeWeights(sp, t.tag, tier)).some((w) => w > 0), `${sp.meta.id} ${t.tag}`).toBe(true);
});

// --- Checks that block ---
it("rejects an answer or wrong choice that doesn't match its own arithmetic", () => {
  const q = mc("What is $20\\%$ of $90$?", ["9", "18", "45", "72"], "B");
  expect(computeErrors({ ...q, qa: { compute: { answer: "0.2*90", wrong: { D: "90-0.2*90" } } } } as Item)).toEqual([]);
  expect(computeErrors({ ...q, qa: { compute: { answer: "0.3*90" } } } as Item)).toHaveLength(1);
  expect(computeErrors({ ...q, qa: { compute: { answer: "0.2*90", wrong: { D: "90-5" } } } } as Item)).toHaveLength(1);
});
const hard = mc("A gardener plants shrubs in a pattern. How many shrubs are in the pattern?", ["10", "12", "14", "16"], "C");
it("confirms a math answer only when a different model reaches it without seeing the key", async () => {
  vi.mocked(generateJSON).mockResolvedValue('{"flawed": false, "answer": "C", "problem": ""}');
  expect((await solveBlind(hard))?.status).toBe("confirmed");
  const [system, user] = vi.mocked(generateJSON).mock.calls[0];
  expect(system + user).not.toMatch(/correct answer is|key/i);
  vi.mocked(generateJSON).mockResolvedValue('{"flawed": false, "answer": "A", "problem": ""}');
  expect((await solveBlind(hard))?.status).toBe("failed");
  vi.mocked(generateJSON).mockResolvedValue('{"flawed": true, "answer": "C", "problem": "No pattern is given"}');
  expect((await solveBlind(hard))?.status).toBe("failed");
  vi.mocked(generateJSON).mockResolvedValue("sorry");
  expect((await solveBlind(hard))?.status).toBe("unavailable");
  vi.mocked(generateJSON).mockRejectedValue(new Error("offline"));
  expect((await solveBlind(hard))?.status).toBe("unavailable");
});
it("never lets the writing model confirm its own answer", async () => {
  models.judge = "writer";
  vi.mocked(generateJSON).mockResolvedValue('{"flawed": false, "answer": "C", "problem": ""}');
  expect(await solveBlind(hard)).toBeNull();
  expect(generateJSON).not.toHaveBeenCalled();
});
it("returns no question whose answer nobody could confirm", async () => {
  const sp = loadSpecPack("alg-linear-eq-one-var")!, plan: Assignment[] = [{ type: "word-setup", tier: "Medium", format: "MC", mistakes: [] }];
  const written = JSON.stringify([{ ...hard, type_tag: "word-setup" }]);
  const run = async (judge: string) => { vi.mocked(generateJSON).mockResolvedValueOnce(written).mockResolvedValue(judge); return generateItems(sp, { count: 1, plan }); };
  expect(await run("no idea")).toHaveLength(0);
  expect(await run('{"flawed": true, "answer": "", "problem": "No pattern"}')).toHaveLength(0);
});
it("blocks near-copies, including ones with new numbers, but not new questions", () => {
  const real = { id: "r1", stem: "A bakery sells muffins for $3 each and loaves of bread for $8 each. On Friday the bakery sold 45 items for a total of $210. How many loaves of bread did the bakery sell on Friday?", options: { A: "15", B: "20", C: "25", D: "30" } };
  const filler = { id: "r2", stem: "The ship left the harbor at dawn and sailed north for six hours before it turned toward the islands in the west.", options: { A: "a", B: "b", C: "c", D: "d" } };
  const index = prepare(buildCopyIndex([real, filler]));
  expect(findCopy({ ...real, options: { A: "30", B: "25", C: "20", D: "15" } }, index)?.kind).toBe("same text");
  const numbers = { ...real, stem: real.stem.replace("$3", "$4").replace("$8", "$9").replace("45", "52").replace("210", "263") };
  expect(findCopy(numbers, index)?.id).toBe("r1");
  expect(findCopy({ stem: "A theater charges $12 for adults and $7 for children. One night 300 people paid $2,900 in all. How many children attended?", options: real.options }, index)).toBeNull();
  expect(JSON.stringify(buildCopyIndex([real]))).not.toMatch(/bakery|muffin/);
});

// --- Unconfirmed questions never reach students ---
it("keeps a confirmation through saving and voids it when anything changes", () => {
  const q = withProof({ ...hard, qa: { verification: "confirmed" } }, 3);
  expect(proven(q, 3)).toBe(true);
  expect(proven(q, 4)).toBe(false);
  for (const change of [{ key: "A" }, { stem: "Other?" }, { options: { ...q.options, D: "18" } }, { figure: { kind: "table", headers: ["x"], rows: [[1]] } }] as Partial<Item>[]) expect(proven({ ...q, ...change }, 3)).toBe(false);
  expect(withProof({ ...hard, qa: { verification: "unchecked" } }, 3).qa?.proof).toBeUndefined();
});
it("refuses quizzes and student files with unconfirmed questions", async () => {
  expect((["confirmed", "failed", "unchecked", "unavailable"] as const).map((v) => studentReady({ ...hard, qa: { verification: v } }))).toEqual([true, false, false, false]);
  for (const [verification, ok] of [["unchecked", false], ["confirmed", true]] as const) {
    const bank = { id: `set-${verification}`, org: "tenant", name: "Set", subsection_id: "alg-linear-eq-one-var", params: {}, created_at: "r1", created_by: "user", items: [{ ...hard, qa: { verification } }] };
    await saveBank(bank);
    const quiz = await QUIZ(new NextRequest(`http://localhost/api/quiz?bank=${bank.id}&token=${encodeURIComponent(await quizToken(bank))}`));
    const file = await EXPORT(new NextRequest("http://localhost/api/export", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ items: bank.items, format: "csv", edition: "student" }) }));
    if (ok) { expect(quiz.status).toBe(200); expect(file.status).toBe(200); }
    else { expect(quiz.status).toBe(409); expect(file.status).toBe(409); }
  }
});

// --- Mistakes the checker used to make (new questions with the same shape) ---
const status = (q: Item) => { const s = answerChecks(q).map((c) => c.status); return s.includes("failed") ? "failed" : s.includes("confirmed") ? "confirmed" : "none"; };
const typed = (stem: string, key: string): Item => ({ item_id: "q", type_tag: "x", tier: "Medium", format: "SPR", stem, key });
it("doesn't reject right answers it used to misread", () => {
  const right = [
    typed("A runner recorded these distances, in miles: 4, 7, 6, 3 and 10. What was the mean distance, in miles?", "6"),
    typed("After a 15% discount, a jacket costs $68. What was the price, in dollars, of the jacket before the discount?", "80"),
    typed("A ribbon is 17 feet long. What is the length of the ribbon, in inches? (1 foot = 12 inches)", "204"),
    mc("Triangle $ABC$ is similar to triangle $DEF$. The measure of angle $A$ is $4^\\circ$ and the measure of angle $B$ is $31^\\circ$. What is the measure of angle $E$?", ["$4^\\circ$", "$31^\\circ$", "$35^\\circ$", "$145^\\circ$"], "B"),
    typed("A recipe uses 2.5 ounces of cocoa for each tray. How many pounds of cocoa are needed for 64 trays? (1 pound = 16 ounces)", "10"),
  ];
  expect(right.map(status)).not.toContain("failed");
});
it("doesn't confirm or reject from a misread question", () => {
  const leg = (key: string) => mc("A ramp and the ground form a right triangle with a hypotenuse of 41 feet and one leg of 9 feet. How long, in feet, is the other leg?", ["9", "32", "40", "42"], key);
  expect(status(leg("C"))).toBe("confirmed");
  expect(status(leg("D"))).toBe("failed");
  const hypotenuse = (key: string) => mc("The legs of a right triangle have lengths of 9 feet and 40 feet. What is the length of the hypotenuse, in feet?", ["31", "41", "49"].concat("60"), key);
  expect(status(hypotenuse("B"))).toBe("confirmed");
  const twoAngles = (key: string) => mc("The measure of angle $J$ is $\\frac{\\pi}{4}$ radians. The measure of angle $K$ is $\\frac{7\\pi}{12}$ radians greater than the measure of angle $J$. What is the measure of angle $K$, in degrees?", ["45", "105", "150", "300"], key);
  expect(["A", "B", "C"].map((k) => status(twoAngles(k)))).toEqual(["none", "none", "none"]);
  const graph = (key: string): Item => mc("The two equations of a system are graphed. Which point is a solution of the system?", ["$(0, 5)$", "$\\left(\\frac{3}{2}, \\frac{7}{2}\\right)$", "$\\left(-\\frac{3}{2}, \\frac{7}{2}\\right)$", "$(-1, 3)$"], key,
    { figure: { kind: "function_graph", xRange: [-6, 4], yRange: [0, 10], functions: [{ expr: "abs(x+1)+3" }, { expr: "x+5" }] } });
  expect(status(graph("C"))).toBe("confirmed");
  expect(status(graph("B"))).toBe("failed");
  const circle = mc("Circle $P$ (shown) is defined by $(x-1)^2+y^2=4$. Circle $Q$ is circle $P$ shifted up 3 units. Which equation defines circle $Q$?", ["$(x-1)^2+(y-3)^2=4$", "$(x-1)^2+(y+3)^2=4$", "$(x-4)^2+y^2=4$", "$(x+2)^2+y^2=4$"], "A",
    { figure: { kind: "function_graph", xRange: [-3, 5], yRange: [-4, 4], functions: [{ expr: "sqrt(4-(x-1)^2)" }, { expr: "-sqrt(4-(x-1)^2)" }], points: [{ x: 1, y: 0 }] } });
  expect(status(circle)).not.toBe("failed");
});
it("still catches wrong answers to those questions when it can work them out", () => {
  expect(status(typed("A runner recorded these distances, in miles: 4, 7, 6, 3 and 10. What was the mean distance, in miles?", "5"))).toBe("failed");
  expect(status(typed("A ribbon is 17 feet long. What is the length of the ribbon, in inches? (1 foot = 12 inches)", "29"))).toBe("failed");
});

// --- Rules from the Step 4 blind review ---
it("rejects fill-in questions with a missing blank, repeated words or a mismatched choice", () => {
  const q = (passage: string, options: string[]) => blankErrors(mc("Which choice completes the text so that it conforms to the conventions of Standard English?", options, "A", { passage }));
  expect(q("The kiln cooled slowly, ______ glaze stayed smooth.", ["so the", "so, the", "so; the", "so: the"])).toEqual([]);
  expect(q("The kiln cooled slowly, so the glaze stayed smooth.", ["so the", "so, the", "so; the", "so: the"])[0]).toContain("0 blanks");
  expect(q("Once the clay dried completely, ______ potters fired it.", ["completely potters", "completely, potters", "completely; potters", "completely: potters"])[0]).toContain("repeat");
  expect(q("The potters mixed the clay and ______ it into bowls.", ["shaped", "Shaping the clay into bowls, the potters mixed it all", "to shape", "shaping"])[0]).toContain("different kind");
});
it("spots a right choice that stands out by length and holds the plan to it", () => {
  const long = mc("Which choice best states the main idea?", ["The painter used a limited palette in every large landscape made that year.", "The painter disliked bright color.", "The painter stopped making landscapes.", "The painter taught other artists."], "A");
  expect(keyStandsOut(long)).toBe(true);
  expect(keyStandsOut({ ...long, key: "B" })).toBe(false);
  const a: Assignment = { type: "x", tier: "Medium", format: "MC", mistakes: [] };
  expect(followsPlan(long, a)).toBe(true);
  expect(followsPlan(long, { ...a, keyNotLongest: true })).toBe(false);
});
it("compares marked angles with the drawing", () => {
  const triangle = (at: string, from: string, to: string) => mc("In the figure, what is the length?", ["1", "2", "3", "4"], "A", { figure: { kind: "geometry", points: [{ id: "A", x: 0, y: 0 }, { id: "B", x: 4, y: 0 }, { id: "C", x: 0, y: 3 }], angles: [{ at, from, to, right: true }] } });
  expect(geometryErrors(triangle("A", "B", "C"))).toEqual([]);
  expect(geometryErrors(triangle("C", "A", "B"))[0]).toContain("90°");
});
it("reads the question after the plan and blocks passages with false facts", async () => {
  expect(extractJSONArray('<plan>use [3, 4]</plan>\n```json\n[{"key":"A"}]\n```')).toEqual([{ key: "A" }]);
  const item = mc("What is the main idea?", ["1", "2", "3", "4"], "A", { passage: "A text." });
  const reply = (factError: string) => JSON.stringify({ best: "A", alsoDefensible: [], confidence: .95, reason: "", factError });
  vi.mocked(generateJSON).mockResolvedValueOnce(reply(""));
  expect((await judgeRWAnswer(item, 1)).status).toBe("confirmed");
  vi.mocked(generateJSON).mockResolvedValueOnce(reply("The work is from 1912, not 1850"));
  expect((await judgeRWAnswer(item, 1)).status).toBe("wrong");
});
it("accepts table probabilities when the table prints no totals", () => {
  const tiles = (key: string) => mc("The table shows tiles by shape and color. If one tile is selected at random, what is the probability that it is square and gray?", ["12/100", "28/100", "28/70", "31/100"], key, { figure: { kind: "table", headers: ["", "White", "Gray"], rows: [["Square", 42, 28], ["Round", 18, 12]] } });
  expect(status(tiles("B"))).not.toBe("failed");
  expect(status(tiles("D"))).toBe("failed");
});
it("gives each planned question its own subject", () => {
  const plan = planItems(loadSpecPack("rw-inferences")!, 30, { random: seeded() });
  expect(new Set(plan.map((p) => p.subject)).size).toBeGreaterThan(12);
  expect(plan.filter((p) => p.keyNotLongest === false).length).toBeGreaterThan(1);
  expect(plan.filter((p) => p.keyNotLongest).length).toBeGreaterThan(15);
});
it("puts fraction choices in order and keeps table labels next to their letters", () => {
  const f = randomizeAnswerKey(mc("What fraction is it?", ["$\\frac{5}{8}$", "$\\frac{2}{9}$", "$\\frac{3}{5}$", "$\\frac{2}{5}$"], "A"));
  expect(Object.values(f.options!)).toEqual(["$\\frac{2}{9}$", "$\\frac{2}{5}$", "$\\frac{3}{5}$", "$\\frac{5}{8}$"]);
  expect(f.key).toBe("D");
  const table = (n: number) => ({ kind: "table" as const, headers: ["x"], rows: [[n]] });
  for (let i = 0; i < 8; i++) {
    const t = randomizeAnswerKey(mc("Which table fits?", ["Table A", "Table B", "Table C", "Table D"], "B", { optionFigures: { A: table(1), B: table(2), C: table(3), D: table(4) } }));
    expect(Object.values(t.options!)).toEqual(["Table A", "Table B", "Table C", "Table D"]);
    expect(t.optionFigures![t.key as "A"]).toEqual(table(2));
  }
});
