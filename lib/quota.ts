import { store, updateJSON } from "./atomic-store";
import { createHash } from "node:crypto";
import type { Session } from "./session-config";

interface Reservation { count: number; hash: string; }
interface Usage { items: number; attempts?: number; pending?: Record<string, Reservation>; completed?: Record<string, Reservation>; }
interface Ticket { org: string; month: string; id: string; count: number; hash: string; }
export class RequestError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
export function requestHash(body: unknown): string {
  return createHash("sha256").update(JSON.stringify(body)).digest("hex");
}
export async function reserveUsage(session: Session, count: number, id: string, hash: string): Promise<Ticket> {
  if (!/^[a-zA-Z0-9_-]{8,140}$/.test(id) || !Number.isSafeInteger(count) || count < 1 || count > 30) throw new RequestError("Invalid request identifier or count", 400);
  const month = new Date().toISOString().slice(0, 7);
  await updateJSON<Usage>("usage", `${session.org}/${month}`, () => ({ items: 0 }), (current) => {
    if (current.pending?.[id] || current.completed?.[id]) throw new RequestError("Request already started; retry with the same identifier to retrieve its result", 409);
    if ((current.attempts ?? 0) + count > session.limit * 4 + 6) throw new RequestError("Monthly generation retry budget reached", 429);
    const reserved = Object.values(current.pending ?? {}).reduce((sum, r) => sum + r.count, 0);
    if (current.items + reserved + count > session.limit) throw new RequestError("Monthly generation limit reached", 429);
    return { ...current, attempts: (current.attempts ?? 0) + count, pending: { ...current.pending, [id]: { count, hash } } };
  });
  return { org: session.org, month, id, count, hash };
}
export async function finishUsage(ticket: Ticket, count: number): Promise<void> {
  if (!Number.isSafeInteger(count) || count < 0 || count > ticket.count) throw new Error("Invalid completed count");
  await updateJSON<Usage>("usage", `${ticket.org}/${ticket.month}`, () => ({ items: 0 }), (current) => {
    if (current.completed?.[ticket.id]) return current;
    const pending = { ...current.pending };
    if (!pending[ticket.id] || pending[ticket.id].hash !== ticket.hash) throw new Error("Missing quota reservation");
    delete pending[ticket.id];
    return { ...current, items: current.items + count, pending, completed: { ...current.completed, [ticket.id]: { count, hash: ticket.hash } } };
  });
}

// The result is durable before settling its reservation. Retrying the same ID repairs
// interrupted settlement and returns the same items without another provider call.
export async function metered<T extends { items: unknown[] }>(session: Session, id: string, hash: string, count: number, operation: () => Promise<T>): Promise<T> {
  const month = new Date().toISOString().slice(0, 7);
  const key = `${session.org}/${month}/${id}`;
  const cached = await store("generation-results").get(key, { type: "json" }) as { hash: string; count: number; result: T } | null;
  if (cached) {
    if (cached.hash !== hash) throw new RequestError("Request identifier was used for different parameters", 409);
    await finishUsage({ org: session.org, month, id, hash, count: cached.count }, cached.result.items.length);
    return cached.result;
  }
  const ticket = await reserveUsage(session, count, id, hash);
  let result: T;
  try { result = await operation(); }
  catch (error) {
    await finishUsage(ticket, 0); // Known failure; an abruptly terminated worker leaves a visible reservation.
    throw error;
  }
  await store("generation-results").setJSON(key, { hash, count, result });
  await finishUsage(ticket, result.items.length);
  return result;
}
