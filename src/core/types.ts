import type { Db, Tx } from "./db";
import type { Instant } from "./time";
import type { EventType, EventPayload, EventOptions, EventEnvelope } from "@/src/contracts/events";
export type Actor = { kind: "customer" | "staff" | "system" | "device"; id?: string };
export type NewJob = { type: string; payload: Record<string, unknown>; runAt: Instant; dedupeKey?: string };
export type CtxBase = { db?: Db; now?: Instant; actor?: Actor; correlationId?: string; causationId?: string };
export type Ctx = {
  tx: Tx; now: Instant; actor: Actor; correlationId: string; causationId?: string;
  emit<K extends EventType>(type: K, payload: EventPayload<K>, opts?: EventOptions): Promise<void>;
  schedule(job: NewJob): Promise<void>;
  cancelJobs(dedupePrefix: string): Promise<void>;
};
export type EventHandler<K extends EventType = EventType> = (ctx: Ctx, payload: EventPayload<K>, event: EventEnvelope<K>) => Promise<void>;
