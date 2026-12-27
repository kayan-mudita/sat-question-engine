import { afterEach, expect, it, vi } from "vitest";
import { strictStorageFetch } from "../lib/atomic-store";
afterEach(() => vi.unstubAllGlobals());
it.each([400, 401, 403, 404, 500, 503])("never accepts a failed conditional write (%s)", async (status) => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status })));
  await expect(strictStorageFetch("https://storage.example", { method: "PUT" })).rejects.toThrow();
});
it("allows absent reads and genuine lost conditional-write races", async () => {
  vi.stubGlobal("fetch", vi.fn(async (_input, init) => new Response(null, { status: init?.method === "PUT" ? 412 : 404 })));
  expect((await strictStorageFetch("https://storage.example")).status).toBe(404);
  expect((await strictStorageFetch("https://storage.example", { method: "PUT" })).status).toBe(412);
});
