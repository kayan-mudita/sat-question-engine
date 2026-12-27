import type { Format, Tier } from "./specpack";
import type { GenConstraints } from "./constraints";
export interface GenerationSlot { tier: Tier; format: Format; }

export function allocateCounts(total: number, weights: number[]): number[] {
  const clean = weights.map((v) => Number.isFinite(v) && v > 0 ? v : 0);
  const sum = clean.reduce((a, b) => a + b, 0);
  if (!sum || !Number.isSafeInteger(total) || total < 0) throw new Error("Invalid distribution");
  const exact = clean.map((w) => total * w / sum);
  const counts = exact.map(Math.floor);
  const order = exact.map((n, i) => ({ i, remainder: n - counts[i] })).sort((a, b) => b.remainder - a.remainder || a.i - b.i);
  const left = total - counts.reduce((a, b) => a + b, 0);
  for (let i = 0; i < left; i++) counts[order[i].i]++;
  return counts;
}

export function generationPlan(count: number, mix: { easy: number; medium: number; hard: number }, mc: number, rw = false, constraints?: GenConstraints): GenerationSlot[] {
  const tiers: Tier[] = ["Easy", "Medium", "Hard"];
  const weights = constraints?.tiers?.length ? tiers.map((t) => constraints.tiers!.includes(t) ? 1 : 0) : [mix.easy, mix.medium, mix.hard];
  const sizes = allocateCounts(count, weights);
  const mcCount = rw || constraints?.formats?.length === 1 && constraints.formats[0] === "MC" ? count
    : constraints?.formats?.length === 1 && constraints.formats[0] === "SPR" ? 0 : allocateCounts(count, [mc, 100 - mc])[0];
  const slots: GenerationSlot[] = [];
  tiers.forEach((tier, i) => { for (let n = 0; n < sizes[i]; n++) slots.push({ tier, format: "SPR" }); });
  // Distribute MC across tiers instead of assigning all MC to the first tier.
  for (let i = 0; i < count; i++) if (Math.floor((i + 1) * mcCount / count) > Math.floor(i * mcCount / count)) slots[i].format = "MC";
  return slots;
}
