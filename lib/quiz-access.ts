import { SignJWT, jwtVerify } from "jose";
import { authSecret } from "./session-config";
import { validId } from "./item-validation";
import type { Bank } from "./store";

export async function quizToken(bank: Bank): Promise<string> {
  return new SignJWT({ org: bank.org, bank: bank.id, revision: bank.created_at })
    .setProtectedHeader({ alg: "HS256" }).setAudience("sat-quiz").setIssuedAt().setExpirationTime("7d").sign(authSecret());
}
export async function readQuizToken(token: string): Promise<{ org: string; bank: string; revision: string } | null> {
  try {
    const { payload } = await jwtVerify(token, authSecret(), { algorithms: ["HS256"], audience: "sat-quiz" });
    if (!validId(payload.org) || !validId(payload.bank) || typeof payload.revision !== "string") return null;
    return { org: payload.org, bank: payload.bank, revision: payload.revision };
  } catch { return null; }
}
export function studentBank(bank: Bank) {
  return { id: bank.id, created_at: bank.created_at, name: bank.name, subsection_id: bank.subsection_id, items: bank.items.map((item) => ({
    item_id: item.item_id, subsection_id: item.subsection_id, type_tag: item.type_tag,
    format: item.format, tier: item.tier, stem: item.stem, options: item.options,
    passage: item.passage, attribution: item.attribution, figure: item.figure, optionFigures: item.optionFigures,
  })) };
}
