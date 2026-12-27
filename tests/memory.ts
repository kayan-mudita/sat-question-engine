import { vi } from "vitest";
const memory = vi.hoisted(() => ({ data: new Map<string, { value: any; etag: string }>(), revision: 0, failKey: "" }));
vi.mock("@netlify/blobs", () => ({ getStore: (options: { name: string } | string) => {
  const name = typeof options === "string" ? options : options.name;
  const key = (k: string) => `${name}:${k}`;
  const get = async (k: string) => {
    await Promise.resolve();
    const record = memory.data.get(key(k));
    return record ? structuredClone(record.value) : null;
  };
  return {
    get,
    getWithMetadata: async (k: string) => {
      await Promise.resolve();
      const record = memory.data.get(key(k));
      return record ? { data: structuredClone(record.value), etag: record.etag, metadata: {} } : null;
    },
    setJSON: async (k: string, value: any, condition: { onlyIfNew?: boolean; onlyIfMatch?: string } = {}) => {
      await Promise.resolve();
      if (memory.failKey === key(k)) { memory.failKey = ""; throw new Error("simulated storage outage"); }
      const previous = memory.data.get(key(k));
      if (condition.onlyIfNew && previous || condition.onlyIfMatch && previous?.etag !== condition.onlyIfMatch) return { modified: false };
      const etag = String(++memory.revision);
      memory.data.set(key(k), { value: structuredClone(value), etag });
      return { modified: true, etag };
    },
    delete: async (k: string) => { memory.data.delete(key(k)); },
    list: async ({ prefix = "" } = {}) => ({ blobs: [...memory.data.keys()].filter((k) => k.startsWith(`${name}:${prefix}`)).map((k) => ({ key: k.slice(name.length + 1) })) }),
  };
} }));
export { memory };
export function resetMemory() { memory.data.clear(); memory.revision = 0; memory.failKey = ""; }
