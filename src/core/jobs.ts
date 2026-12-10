import { and, eq, isNull, lte, notInArray, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { db, type Db, type Tx } from "./db";
import { now, wallNow, wallNowMs, configureClockRunner, moveClockTo } from "./clock";
import { createCtx } from "./execution";
import { job } from "@/src/db/schema/core";
import * as schema from "@/src/db/schema";
import type { Ctx } from "./types";
import { maskEmails } from "./logger";
export { schedule, cancelJobs } from "./execution";
export type { NewJob } from "./types";
export type Job = typeof job.$inferSelect;
export type JobHandler<P = Record<string, unknown>> = (ctx: Ctx, payload: P, record: Job) => Promise<void>;
const handlers = new Map<string, JobHandler>();
export function registerJobHandler<P = Record<string, unknown>>(type: string, handler: JobHandler<P>): () => void {
  const existing = handlers.get(type);
  if (existing && existing !== handler) throw new Error(`Job handler already registered: ${type}`);
  handlers.set(type, handler as JobHandler);
  return () => { if (handlers.get(type) === handler) handlers.delete(type); };
}
const BACKOFF = [5_000, 30_000, 120_000, 600_000] as const;
async function recordFailure(tx: Tx, record: Job, error: unknown, businessNow: Date): Promise<void> {
  const [current] = await tx.select().from(job).where(eq(job.id, record.id)).for("update");
  if (!current || current.status !== "pending") return;
  const attempts = current.attempts + 1;
  const errorText = maskEmails(error instanceof Error ? error.message : String(error)).slice(0, 2000);
  const delay = BACKOFF[attempts - 1];
  const exhausted = delay === undefined;
  await tx.update(job).set({ attempts, lastError: errorText, status: exhausted ? "failed" : "pending", retryAfter: exhausted ? null : new Date(wallNowMs() + delay) }).where(eq(job.id, record.id));
  if (exhausted) await createCtx(tx, { now: businessNow, correlationId: record.correlationId ?? undefined, causationId: record.causationId ?? undefined })
    .emit("job.failed", { jobId: record.id, type: record.type, attempts, error: errorText });
}
export type RunJobsOptions = { db?: Db; advanceClock?: boolean; deadline?: number };
/** Each handler commits separately. Session lock covers rollback + failure recording. */
export async function runDueJobs(until: Date, options: RunJobsOptions = {}): Promise<number> {
  const database = options.db ?? db;
  const client = await database.$client.connect();
  const connection = drizzle(client, { schema });
  const skipped: string[] = [];
  let count = 0;
  let clockReadLock = false;
  try {
    if (!options.advanceClock) {
      await client.query("SELECT pg_advisory_lock_shared(hashtextextended('engine:clock', 0))");
      clockReadLock = true;
    }
    while (options.deadline === undefined || wallNowMs() < options.deadline) {
      let record: Job | undefined;
      let locked = false;
      let businessNow = until;
      try {
        const result = await connection.transaction(async (tx) => {
          const [candidate] = await tx.select().from(job).where(and(eq(job.status, "pending"), lte(job.runAt, until),
            or(isNull(job.retryAfter), lte(job.retryAfter, wallNow())), skipped.length ? notInArray(job.id, skipped) : undefined))
            .orderBy(job.runAt, job.id).limit(1).for("update", { skipLocked: true });
          if (!candidate) return "empty";
          record = candidate;
          const lock = await tx.execute<{ locked: boolean }>(sql`SELECT pg_try_advisory_lock(hashtextextended(${`job:${candidate.id}`}, 0)) AS locked`);
          locked = lock.rows[0].locked;
          if (!locked) { skipped.push(candidate.id); return "skip"; }
          businessNow = options.advanceClock ? candidate.runAt : await now(tx);
          if (options.advanceClock) await moveClockTo(tx, candidate.runAt);
          const handler = handlers.get(candidate.type);
          if (!handler) throw new Error(`No job handler registered: ${candidate.type}`);
          await handler(createCtx(tx, { now: businessNow, correlationId: candidate.correlationId ?? undefined, causationId: candidate.causationId ?? undefined }), candidate.payload, candidate);
          // A handler may explicitly cancel its own pending job.
          await tx.update(job).set({ status: "done", retryAfter: null }).where(and(eq(job.id, candidate.id), eq(job.status, "pending")));
          return "done";
        });
        if (result === "empty") break;
        if (result === "done") count++;
      } catch (error) {
        if (!record || !locked) throw error;
        // Handler writes were rolled back. This is a new transaction on the same connection.
        await connection.transaction((tx) => recordFailure(tx, record!, error, businessNow));
        skipped.push(record.id);
      } finally {
        if (record && locked) await client.query("SELECT pg_advisory_unlock(hashtextextended($1, 0))", [`job:${record.id}`]);
      }
    }
  } finally {
    try { if (clockReadLock) await client.query("SELECT pg_advisory_unlock_shared(hashtextextended('engine:clock', 0))"); }
    finally { client.release(); }
  }
  return count;
}
configureClockRunner((until, database) => runDueJobs(until, { db: database, advanceClock: true }));
