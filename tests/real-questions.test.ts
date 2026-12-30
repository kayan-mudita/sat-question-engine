// Runs the answer checks over a private set of real questions with known answers. The questions
// are never stored in this repository: point SETWISE_REAL_QUESTIONS at the JSON file to run it.
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { answerChecks } from "../lib/verify";
import type { Item } from "../lib/specpack";

type Real = { id: string; skill: string; format: "MC" | "SPR"; stem: string; options: Record<string, string> | null; key: string; sure: boolean };
const file = process.env.SETWISE_REAL_QUESTIONS;
const LETTERS = ["A", "B", "C", "D"];

describe.skipIf(!file)("real questions", () => {
  it("never rejects a right answer and never confirms a wrong one", () => {
    const real = (Object.values(JSON.parse(fs.readFileSync(file!, "utf8"))) as Real[])
      .filter((q) => !q.skill.startsWith("rw-") && q.sure && q.key);
    const rejected: string[] = [], wrongConfirmed: string[] = [];
    let confirmed = 0, caught = 0, wrong = 0;
    const unsettled: string[] = [];
    for (const q of real) {
      const item = { item_id: q.id, type_tag: "real", tier: "Medium", format: q.format, stem: q.stem, options: q.options ?? undefined, key: q.key } as Item;
      const verdict = (key: string) => {
        const checks = answerChecks({ ...item, key });
        const failed = checks.filter((c) => c.status === "failed");
        return failed.length ? `failed ${failed.map((c) => `${c.checker}: ${c.note}`).join("; ")}` : checks.some((c) => c.status === "confirmed") ? "confirmed" : "none";
      };
      const right = verdict(q.key);
      if (right === "confirmed") confirmed++; else unsettled.push(`${q.id} ${q.skill}`);
      if (right.startsWith("failed")) rejected.push(`${q.id} ${q.skill} ${right}`);
      if (q.format !== "MC") continue;
      for (const key of LETTERS.filter((k) => k !== q.key)) {
        const v = verdict(key); wrong++;
        if (v.startsWith("failed")) caught++;
        if (v === "confirmed") wrongConfirmed.push(`${q.id}${key} ${q.skill}`);
      }
    }
    if (process.env.SETWISE_REAL_REPORT) fs.writeFileSync(process.env.SETWISE_REAL_REPORT, JSON.stringify({ total: real.length, confirmed, caught, wrong, rejected, wrongConfirmed, unsettled }, null, 1));
    expect(rejected).toEqual([]);
    expect(wrongConfirmed).toEqual([]);
  }, 60000);
});
