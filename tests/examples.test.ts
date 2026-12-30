import { expect, it } from "vitest";
import { loadExemplars, selectExemplars } from "../lib/exemplars";
import { listSpecPacks, loadSpecPack, type Item, type TierKey } from "../lib/specpack";
import { answerChecks, structuralVerify } from "../lib/verify";
import { copyIndex, findCopy } from "../lib/near-copy";
const skills = listSpecPacks().map((s) => loadSpecPack(s.id)!);
const all = skills.flatMap((sp) => loadExemplars(sp.meta.id).map((e, i) => ({ sp, e, item: { ...e, item_id: `${sp.meta.id}-${i}` } as Item })));
it("has sound original examples at every difficulty of every skill", () => {
  const problems: string[] = [];
  for (const sp of skills) for (const tier of ["Easy", "Medium", "Hard"])
    if (loadExemplars(sp.meta.id).filter((e) => e.tier === tier).length < 2) problems.push(`${sp.meta.id}: fewer than two ${tier} examples`);
  for (const { sp, e, item } of all) {
    const name = `${item.item_id} ${e.type_tag}`;
    problems.push(...structuralVerify(item, sp).notes.map((n) => `${name}: ${n}`));
    if (sp.meta.test === "Math") problems.push(...answerChecks(item).filter((c) => c.status === "failed").map((c) => `${name}: ${c.checker} ${c.note}`));
    const unknown = Object.values(e.mistakes ?? {}).filter((c) => !(c in sp.distractor_archetypes.definitions));
    if (unknown.length) problems.push(`${name}: unknown mistake ${unknown}`);
    if (e.format === "MC" && Object.keys(e.mistakes ?? {}).sort().join("") !== "ABCD".replace(e.key, "")) problems.push(`${name}: mistakes don't line up with the wrong choices`);
    const entry = sp.type_taxonomy.find((t) => t.tag === e.type_tag);
    if (!entry?.counts || !Object.values(entry.counts[e.tier.toLowerCase() as TierKey]).some(Boolean)) problems.push(`${name}: this type was never seen at ${e.tier}`);
  }
  expect(problems).toEqual([]);
});
it.runIf(!!copyIndex())("has no example close to a real question", () => {
  expect(all.flatMap(({ item }) => { const m = findCopy(item, copyIndex()!); return m ? [`${item.item_id}: ${m.kind} ${m.id} ${m.share.toFixed(2)}`] : []; })).toEqual([]);
});
it("shows the closest examples first and rotates the rest", () => {
  const plan = [{ type: "no-solution", tier: "Hard" as const, format: "SPR" as const }];
  const picks = [0, 1, 2, 3, 4, 5].map((seed) => selectExemplars("alg-systems-linear-eq", plan, seed));
  for (const p of picks) { expect(p).toHaveLength(3); expect(p[0].type_tag).toBe("no-solution"); expect(p[1].tier).toBe("Hard"); }
  expect(new Set(picks.map((p) => p[2].stem)).size).toBeGreaterThan(1);
});
