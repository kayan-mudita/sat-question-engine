import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetMemory } from "./memory";
import { compileExpr, compileMulti } from "../lib/mathexpr";
import { validateItem, validateFigure, invalidateVerification } from "../lib/item-validation";
import { escapeHtml } from "../lib/html";
import { authSecret, codeTable } from "../lib/session-config";
import { refreshSession, mintSession, isEditor } from "../lib/auth";
import { store } from "../lib/atomic-store";
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

beforeEach(() => { resetMemory(); vi.unstubAllEnvs(); });
describe("arithmetic boundary", () => {
  it("evaluates supported expressions without JavaScript compilation", () => {
    expect(compileExpr("x^2 + 2*x - sqrt(9)")?.(3)).toBe(12);
    expect(compileExpr("-x^2")?.(3)).toBe(-9);
    expect(compileExpr("2^-2")?.(0)).toBe(.25);
    expect(compileMulti("a^2+b", ["a", "b"])?.({ a: 3, b: 2 })).toBe(11);
  });
  it.each(["globalThis", "x.constructor", "sqrt.constructor('return 1')()", "x=3", "[1,2]", "import('x')", "unknown(x)", "x; 2", "2".repeat(3000)])("rejects unsupported input %s", (expression) => {
    expect(compileExpr(expression)).toBeNull();
  });
  it("rejects unbounded expressions and invalid figures", () => {
    expect(compileExpr("(".repeat(40) + "x" + ")".repeat(40))).toBeNull();
    expect(validateFigure({ kind: "number_line", min: 0, max: 1, step: 0 })).not.toEqual([]);
    expect(validateItem({ stem: "hi" })).not.toEqual([]);
  });
});
describe("session configuration and live entitlement", () => {
  it("has no default credentials or signing secret", () => {
    vi.stubEnv("AUTH_SECRET", ""); vi.stubEnv("ACCESS_CODES", "");
    expect(() => authSecret()).toThrow(); expect(codeTable().size).toBe(0);
  });
  it("rejects malformed seeded permissions", () => {
    vi.stubEnv("ACCESS_CODES", "example:tenant:person:superuser:100");
    expect(() => codeTable()).toThrow();
  });
  it("refreshes plans and immediately rejects inactive customers", async () => {
    const record = { org: "tenant", email: "t@example.com", plan: "starter", active: true };
    await store("orgs").setJSON("org/tenant", record);
    const session = { org: "tenant", user: record.email, role: "owner" as const, limit: 10000, source: "billing" as const };
    expect((await refreshSession(session))?.limit).toBe(500);
    await store("orgs").setJSON("org/tenant", { ...record, active: false });
    expect(await refreshSession(session)).toBeNull();
  });
  it("revokes removed seeded codes and refuses invalid session claims", async () => {
    vi.stubEnv("ACCESS_CODES", "");
    expect(await refreshSession({ org: "tenant", user: "old", role: "owner", limit: 100, source: "seeded" })).toBeNull();
    await expect(mintSession({ org: "../tenant", user: "bad", role: "owner", limit: 1 })).rejects.toThrow();
  });
  it("invalidates old QA metadata after edits", () => {
    const edited = invalidateVerification({ item_id: "q", type_tag: "t", tier: "Easy", format: "SPR", stem: "What is five?", key: "5", qa: { verification: "confirmed", verify_pass: true } });
    expect(edited.qa?.verification).toBe("unchecked"); expect(edited.qa?.verify_pass).toBeUndefined();
  });
});

it("escapes HTML in typesetting error fallbacks", () => {
  expect(escapeHtml('<img src="x" onerror="alert(1)">')).toBe('&lt;img src=&quot;x&quot; onerror=&quot;alert(1)&quot;&gt;');
});

it("preserves configured legacy owners without granting customer editorial access",()=>{
  vi.stubEnv("ENGINE_OWNER","");
  vi.stubEnv("ACCESS_CODES","example:tenant:editor:owner:100");
  const owner={org:"tenant",user:"editor",role:"owner" as const,limit:100,source:"seeded" as const};
  expect(isEditor(owner)).toBe(true);
  expect(isEditor({...owner,user:"stranger"})).toBe(false);
  expect(isEditor({...owner,source:"billing"})).toBe(false);
  vi.stubEnv("ENGINE_OWNER","named");
  expect(isEditor(owner)).toBe(false);
});
