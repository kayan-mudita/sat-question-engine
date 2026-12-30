// Proof that a question's answer was confirmed. It lets a saved set keep the result without
// paying for the check again, and any change to the question or its answer voids it.
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Item } from "./specpack";

function sign(item: Item, version: number): string | undefined {
  const secret = process.env.CATALOG_SECRET || process.env.AUTH_SECRET;
  if (!secret) return;
  const content = [version, item.subsection_id, item.format, item.passage ?? "", item.stem, ...["A", "B", "C", "D"].map((k) => item.options?.[k as "A"] ?? ""),
    item.figure ?? null, item.optionFigures ?? null, item.key, item.spr_accepted_forms ?? ""];
  return createHmac("sha256", secret).update("setwise-confirmed-v1\n" + JSON.stringify(content)).digest("base64url");
}
export function withProof(item: Item, version: number): Item {
  const proof = item.qa?.verification === "confirmed" ? sign(item, version) : undefined;
  return proof ? { ...item, qa: { ...item.qa, proof } } : item;
}
export function proven(item: Item, version: number): boolean {
  const given = item.qa?.proof, expected = sign(item, version);
  if (typeof given !== "string" || !expected || given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}
