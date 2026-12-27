export async function request<T = any>(path: string, body?: unknown, method = body === undefined ? "GET" : "POST", signal?: AbortSignal, key?: string): Promise<T> {
  const res = await fetch(path, { method, signal, cache: "no-store",
    headers: { "Content-Type": "application/json", ...(key ? { "Idempotency-Key": key } : {}) },
    body: JSON.stringify(body) });
  const data = await res.json().catch(() => null);
  if (!res.ok || data == null || data.ok === false)
    throw new Error(data?.error || (res.status === 401 ? "Your session expired. Sign in again." : "We couldn’t complete that request. Please try again."));
  return data;
}
export const message = (e: unknown) => e instanceof Error ? e.message : "Something went wrong. Please try again.";
export type Skill = { id: string; subsection: string; domain: string; test: string };
export const defaultSkill = "alg-linear-eq-one-var";
export const prettyDate = (date: string) => new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
