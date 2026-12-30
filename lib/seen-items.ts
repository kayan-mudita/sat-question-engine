// Remembers which questions an organization has already been given, per skill, so the same
// question is not handed out twice across separate generations.
import { createHash } from "node:crypto";
import { store, updateJSON } from "./atomic-store";
import type { Item } from "./specpack";

const SEEN_CAP = 800;
const text = (value: unknown) => String(value ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

// Digits, math symbols and the figure all count: the same template with new numbers, a flipped
// inequality or a different graph is a different question. Only answer order is ignored.
export function itemFingerprint(item: Item): string {
  const options = (["A", "B", "C", "D"] as const)
    .map((letter) => `${text(item.options?.[letter])}|${JSON.stringify(item.optionFigures?.[letter] ?? null)}`).sort();
  return createHash("sha256")
    .update(JSON.stringify([text(item.passage), text(item.stem), options, item.figure ?? null]))
    .digest("hex").slice(0, 24);
}

const key = (org: string, subsection: string) => `${org}/${subsection}`;

export async function getSeen(org: string, subsection: string): Promise<Set<string>> {
  const record = await store("seen").get(key(org, subsection), { type: "json" }) as { ids: string[] } | null;
  return new Set(record?.ids ?? []);
}

// Records the items and returns only those that were new. Checking and recording happen in one
// atomic write, so two simultaneous requests cannot both be given the same question.
export async function claimUnseen(org: string, subsection: string, items: Item[]): Promise<Item[]> {
  if (!items.length) return [];
  let fresh: Item[] = [];
  await updateJSON<{ ids: string[] }>("seen", key(org, subsection), () => ({ ids: [] }), (current) => {
    const known = new Set(current.ids);
    const added: string[] = [];
    fresh = items.filter((item) => { // Reset on every attempt: a lost race reruns this.
      const id = itemFingerprint(item);
      if (known.has(id)) return false;
      known.add(id); added.push(id);
      return true;
    });
    return { ids: [...added, ...current.ids].slice(0, SEEN_CAP) };
  });
  return fresh;
}
