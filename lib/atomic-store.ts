import { getStore } from "@netlify/blobs";

// An unsuccessful conditional write must never be reported as a successful claim.
export const strictStorageFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  const readMiss = ["GET", "HEAD"].includes(method) && [304, 404].includes(response.status);
  const lostRace = method === "PUT" && response.status === 412;
  if (!response.ok && !readMiss && !lostRace) throw new Error(`Storage request failed (${response.status})`);
  return response;
};
export function store(name: string) {
  return getStore({ name, consistency: "strong", fetch: strictStorageFetch });
}

export async function updateJSON<T>(
  name: string, key: string, initial: () => T, change: (current: T) => T,
): Promise<T> {
  const db = store(name);
  for (let attempt = 0; attempt < 12; attempt++) {
    let previous = await db.getWithMetadata(key, { type: "json" });
    if (previous && !previous.etag) {
      // The local Blobs server supplies ETags on list and PUT, but omits them on GET.
      // Read again AFTER obtaining the tag so a concurrent write causes a failed CAS.
      const tag = (await db.list({ prefix: key })).blobs.find(b => b.key === key)?.etag;
      if (!tag) throw new Error("Storage response missing ETag");
      previous = await db.getWithMetadata(key, { type: "json" });
      if (!previous) continue;
      previous = { ...previous, etag: tag };
    }
    const next = change(previous ? previous.data as T : initial());
    const result = await db.setJSON(key, next, previous
      ? { onlyIfMatch: previous.etag! }
      : { onlyIfNew: true });
    if (result.modified) return next;
  }
  throw new Error("Storage is busy; please retry");
}

export async function createJSON<T>(name: string, key: string, value: T): Promise<T> {
  const db = store(name);
  if ((await db.setJSON(key, value, { onlyIfNew: true })).modified) return value;
  const existing = await db.get(key, { type: "json" });
  if (existing == null) throw new Error("Storage claim unavailable; please retry");
  return existing as T;
}
