// Server-side loader + retrieval for the public-domain passage corpus (corpus/passages.json).
// Reads from disk like specpack.ts, so this is NOT client-safe — only the API route imports it.
import fs from "fs";
import path from "path";
import { RW_CROSS_TEXT_ID } from "./rw-source";

export interface Passage {
  id: string;
  title: string;
  author: string;
  year: number;
  source: string;              // e.g. "Project Gutenberg", "National Archives"
  license: "public-domain";
  genre: string;               // literature | science | social-science | speech | founding-document | ...
  theme: string;               // used to pair texts for cross-text items
  attribution: string;         // "Adapted from <Title> (<Year>)." — shown under the passage
  text: string;
}

let CACHE: Passage[] | null = null;

export function loadCorpus(): Passage[] {
  if (CACHE) return CACHE;
  const file = path.join(process.cwd(), "corpus", "passages.json");
  if (!fs.existsSync(file)) return (CACHE = []);
  try {
    CACHE = JSON.parse(fs.readFileSync(file, "utf8")) as Passage[];
  } catch {
    CACHE = [];
  }
  return CACHE;
}

export function corpusSize(): number {
  return loadCorpus().length;
}

// Simple Fisher–Yates over a copy (Math.random is fine in a request handler).
function shuffled<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// True if any of the avoid strings names this passage (title/author/attribution match).
// Lets us reuse the existing R&W topic-memory (avoid_topics) to dodge recently-used texts.
function isAvoided(p: Passage, avoid: string[]): boolean {
  const hay = `${p.title} ${p.author} ${p.attribution}`.toLowerCase();
  return avoid.some((a) => {
    const s = a.trim().toLowerCase();
    return s.length > 3 && (hay.includes(s) || s.includes(p.title.toLowerCase()));
  });
}

// Pick n distinct passages, preferring ones not in `avoid` and spreading across genres.
// Falls back to allowing repeats only if the corpus is smaller than n.
export function pickPassages(n: number, avoid: string[] = []): Passage[] {
  const all = loadCorpus();
  if (!all.length) return [];
  const fresh = shuffled(all.filter((p) => !isAvoided(p, avoid)));
  const pool = fresh.length >= n ? fresh : shuffled(all);
  return pool.slice(0, Math.min(n, pool.length));
}

// Pick n theme-matched pairs for cross-text items. Each pair shares a theme but has
// distinct authors. Returns fewer pairs than requested if the corpus can't supply them.
export function pickPairs(n: number, avoid: string[] = []): [Passage, Passage][] {
  const all = loadCorpus();
  const byTheme = new Map<string, Passage[]>();
  for (const p of all) {
    const k = p.theme.toLowerCase();
    (byTheme.get(k) ?? byTheme.set(k, []).get(k)!).push(p);
  }
  const themesWithPairs = shuffled([...byTheme.values()].filter((g) => g.length >= 2));
  const pairs: [Passage, Passage][] = [];
  for (const group of themesWithPairs) {
    if (pairs.length >= n) break;
    const g = shuffled(group.filter((p) => !isAvoided(p, avoid)));
    const use = g.length >= 2 ? g : shuffled(group);
    if (use.length >= 2) pairs.push([use[0], use[1]]);
  }
  return pairs.slice(0, n);
}

export function needsPairs(subsectionId: string): boolean {
  return subsectionId === RW_CROSS_TEXT_ID;
}
