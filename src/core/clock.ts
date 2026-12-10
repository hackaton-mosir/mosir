import { eq, sql } from "drizzle-orm";
import { db, type Db, type DbExecutor, type Tx } from "./db";
import { getEnv } from "./env";
import { DomainError } from "./errors";
import { engineClock } from "@/src/db/schema/core";
import { createCtx } from "./execution";

export const wallNow = (): Date => new Date();
export const wallNowMs = (): number => Date.now();
let runner: ((until: Date, database: Db) => Promise<number>) | undefined;
/** Queue installs this port; clock has no dependency on the job dispatcher. */
export function configureClockRunner(value: NonNullable<typeof runner>): void { runner = value; }
export async function now(database: DbExecutor = db): Promise<Date> {
  const wall = wallNowMs();
  if (getEnv().DEV_MODULES !== "1") return new Date(wall);
  const [clock] = await database.select().from(engineClock).where(eq(engineClock.id, 1));
  return new Date(wall + (clock?.offsetMs ?? 0));
}
/** Internal: forward-only global offset; jobs may already be overdue. */
export async function moveClockTo(tx: Tx, target: Date): Promise<void> {
  const offsetMs = target.getTime() - wallNowMs();
  await tx.insert(engineClock).values({ id: 1, offsetMs }).onConflictDoUpdate({
    target: engineClock.id, set: { offsetMs: sql`greatest(${engineClock.offsetMs}, ${offsetMs})` },
  });
}
export type ClockChange = { from: Date; to: Date; jobsRun: number };
async function changeClock(database: Db, target: (from: Date) => Date): Promise<ClockChange> {
  if (getEnv().DEV_MODULES !== "1") throw new DomainError("not_found");
  if (!runner) throw new Error("Clock queue is not registered: call bootstrap() before advancing time");
  return database.transaction(async (guard) => {
    // Serializes complete advances, including the transactions of their individual jobs.
    await guard.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('engine:clock', 0))`);
    const from = await now(guard), to = target(from);
    if (!Number.isFinite(to.getTime())) throw new DomainError("validation_failed");
    if (to < from) throw new DomainError("clock_backwards");
    const jobsRun = await runner!(to, database);
    await moveClockTo(guard, to);
    await createCtx(guard, { now: to }).emit("dev.clock_changed", { from: from.toISOString(), to: to.toISOString() });
    return { from, to, jobsRun };
  });
}
export function setClock(target: Date, database: Db = db): Promise<ClockChange> { return changeClock(database, () => target); }
export function advance(minutes: number, database: Db = db): Promise<ClockChange> {
  if (!Number.isFinite(minutes)) return Promise.reject(new DomainError("validation_failed"));
  return changeClock(database, (from) => new Date(from.getTime() + minutes * 60_000));
}
