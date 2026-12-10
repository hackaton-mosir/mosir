import { and, eq, sql } from "drizzle-orm";
import type { Tx } from "./db";
import type { Ctx, CtxBase, EventHandler, NewJob } from "./types";
import type { EventType, EventPayload, EventOptions, EventEnvelope } from "@/src/contracts/events";
import { eventLog, job } from "@/src/db/schema/core";
import { newId } from "./ids";

const handlers = new Map<EventType, EventHandler[]>();
const depths = new WeakMap<Ctx, number>();
export const MAX_EVENT_DEPTH = 8;
export class EventDepthError extends Error {
  constructor() { super("Event depth limit exceeded (8)"); this.name = "EventDepthError"; }
}
export function registerEventHandler<K extends EventType>(type: K, handler: EventHandler<K>): () => void {
  const list = handlers.get(type) ?? [];
  const stored = handler as EventHandler;
  if (!list.includes(stored)) list.push(stored);
  handlers.set(type, list);
  return () => { const index = list.indexOf(stored); if (index >= 0) list.splice(index, 1); };
}

/** Internal constructor used by request and job transactions; no network effects. */
export function createCtx(tx: Tx, base: CtxBase & { now: Date }, depth = 0): Ctx {
  const ctx: Ctx = {
    tx, now: base.now, actor: base.actor ?? { kind: "system" }, correlationId: base.correlationId ?? newId(), causationId: base.causationId,
    emit: (type, payload, opts) => emit(ctx, type, payload, opts),
    schedule: (input) => schedule(ctx, input),
    cancelJobs: (prefix) => cancelJobs(ctx, prefix),
  };
  depths.set(ctx, depth);
  return ctx;
}

export async function emit<K extends EventType>(ctx: Ctx, type: K, payload: EventPayload<K>, opts: EventOptions = {}): Promise<void> {
  const depth = depths.get(ctx) ?? 0;
  if (depth >= MAX_EVENT_DEPTH) throw new EventDepthError();
  const [record] = await ctx.tx.insert(eventLog).values({
    type, payload, facilityId: opts.facilityId, subjectId: opts.subjectId, occurredAt: ctx.now,
    correlationId: ctx.correlationId, causationId: ctx.causationId, actor: ctx.actor,
  }).returning({ id: eventLog.id });
  const event: EventEnvelope<K> = { ...opts, id: String(record.id), type, payload, occurredAt: ctx.now.toISOString(), correlationId: ctx.correlationId, causationId: ctx.causationId };
  const child = createCtx(ctx.tx, { ...ctx, causationId: event.id }, depth + 1);
  for (const handler of [...(handlers.get(type) ?? [])]) await (handler as EventHandler<K>)(child, payload, event);
}
export async function schedule(ctx: Ctx, input: NewJob): Promise<void> {
  await ctx.tx.insert(job).values({ id: newId(), ...input, correlationId: ctx.correlationId, causationId: ctx.causationId })
    .onConflictDoNothing({ target: job.dedupeKey, where: sql`${job.status} = 'pending'` });
}
export async function cancelJobs(ctx: Ctx, prefix: string): Promise<void> {
  // Prefix comparison rather than LIKE: '%' and '_' are literal identifier characters.
  await ctx.tx.update(job).set({ status: "cancelled" }).where(and(eq(job.status, "pending"), sql`left(${job.dedupeKey}, ${prefix.length}) = ${prefix}`));
}
