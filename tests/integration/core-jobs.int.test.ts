import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { now, advance, setClock, wallNowMs } from "@/src/core/clock";
import { withCtx } from "@/src/core/ctx";
import { registerJobHandler, runDueJobs } from "@/src/core/jobs";
import { registerEventHandler } from "@/src/core/events";
import { eventLog, job } from "@/src/db/schema";
import { setupTestDb, truncateAll } from "./helpers/db";

const db = setupTestDb();
const cleanup: (() => void)[] = [];
beforeEach(() => truncateAll(db));
afterEach(() => { for (const off of cleanup.splice(0)) off(); });
const shifted = (date: Date, ms: number) => new Date(date.getTime() + ms);

describe("durable job engine", () => {
  it("I-J1: failed handlers roll back, don't block later jobs, and fail after five wall-clock retries", async () => {
    const base = await now(db);
    cleanup.push(registerJobHandler("test.bad", async (ctx) => { await ctx.emit("light.switched", { on: false }); throw new Error("offline for user@example.test"); }));
    cleanup.push(registerJobHandler("test.good", async (ctx) => { await ctx.emit("light.switched", { on: true }); }));
    await withCtx({ db, now: base }, async (ctx) => {
      await ctx.schedule({ type: "test.bad", payload: {}, runAt: base, dedupeKey: "bad" });
      await ctx.schedule({ type: "test.good", payload: {}, runAt: shifted(base, 1), dedupeKey: "good" });
    });
    expect(await runDueJobs(shifted(base, 60_000), { db })).toBe(1);
    let [failed] = await db.select().from(job).where(eq(job.type, "test.bad"));
    expect(failed).toMatchObject({ status: "pending", attempts: 1, lastError: "offline for [email]" });
    expect(failed.retryAfter!.getTime() - wallNowMs()).toBeGreaterThan(3000);
    expect(await db.select().from(eventLog)).toHaveLength(1);
    expect(await runDueJobs(shifted(base, 7 * 86400_000), { db })).toBe(0);
    expect((await db.select().from(job).where(eq(job.id, failed.id)))[0].attempts).toBe(1);
    const delays = [30_000, 120_000, 600_000];
    for (let attempt = 2; attempt <= 5; attempt++) {
      // Make wall time eligible without sleeping or advancing the business clock.
      await db.update(job).set({ retryAfter: sql`clock_timestamp() - interval '1 second'` }).where(eq(job.id, failed.id));
      await runDueJobs(shifted(base, 7 * 86400_000), { db });
      [failed] = await db.select().from(job).where(eq(job.id, failed.id));
      expect(failed.attempts).toBe(attempt);
      if (attempt < 5) expect(failed.retryAfter!.getTime() - wallNowMs()).toBeGreaterThan(delays[attempt - 2] - 2000);
    }
    expect(failed.status).toBe("failed");
    const failureEvents = await db.select().from(eventLog).where(eq(eventLog.type, "job.failed"));
    expect(failureEvents).toHaveLength(1);
    expect(failureEvents[0].payload).toMatchObject({ jobId: failed.id, attempts: 5 });
    expect(await db.select().from(eventLog)).toHaveLength(2);
  });
  it("I-J2: advance six hours runs jobs and their chains in run_at order with ctx.now = run_at", async () => {
    const base = await now(db);
    const seen: string[] = [];
    cleanup.push(registerJobHandler("test.tick", async (ctx, payload) => {
      seen.push(ctx.now.toISOString());
      if (payload.chain) await ctx.schedule({ type: "test.tick", payload: {}, runAt: shifted(ctx.now, 60_000), dedupeKey: "chain" });
    }));
    await withCtx({ db, now: base }, async (ctx) => {
      for (const hour of [5, 1, 3]) await ctx.schedule({ type: "test.tick", payload: { chain: hour === 1 }, runAt: shifted(base, hour * 3600_000), dedupeKey: `hour:${hour}` });
    });
    const result = await advance(360, db);
    expect(result.jobsRun).toBe(4);
    expect(seen).toEqual([3600_000, 3660_000, 10800_000, 18000_000].map((ms) => shifted(base, ms).toISOString()));
    expect((await now(db)).getTime()).toBeGreaterThanOrEqual(result.to.getTime());
    await expect(advance(-1, db)).rejects.toMatchObject({ code: "clock_backwards" });
    await expect(setClock(base, db)).rejects.toMatchObject({ code: "clock_backwards" });
  });
  it("I-J3: parallel queue runners execute a job exactly once", async () => {
    const base = await now(db);
    let called = 0;
    cleanup.push(registerJobHandler("test.once", async (ctx) => { called++; await ctx.tx.execute(sql`SELECT pg_sleep(0.1)`); }));
    await withCtx({ db, now: base }, (ctx) => ctx.schedule({ type: "test.once", payload: {}, runAt: base, dedupeKey: "once" }));
    const results = await Promise.all([runDueJobs(shifted(base, 1000), { db }), runDueJobs(shifted(base, 1000), { db })]);
    expect(results.reduce((sum, item) => sum + item, 0)).toBe(1);
    expect(called).toBe(1);
  });
  it("parallel runners record one failure while the failed handler transaction rolls back", async () => {
    const base = await now(db);
    let called = 0;
    cleanup.push(registerJobHandler("test.once-failed", async (ctx) => {
      called++; await ctx.tx.execute(sql`SELECT pg_sleep(0.1)`); throw new Error("offline");
    }));
    await withCtx({ db, now: base }, (ctx) => ctx.schedule({ type: "test.once-failed", payload: {}, runAt: base }));
    await Promise.all([runDueJobs(shifted(base, 1000), { db }), runDueJobs(shifted(base, 1000), { db })]);
    expect(called).toBe(1);
    expect((await db.select().from(job))[0].attempts).toBe(1);
  });
  it("deduplicates only pending jobs, and cancellation treats prefix characters literally", async () => {
    const base = await now(db);
    await withCtx({ db, now: base }, async (ctx) => {
      const input = { type: "test.dedupe", payload: {}, runAt: base, dedupeKey: "hold_%:one" };
      await ctx.schedule(input); await ctx.schedule(input);
      await ctx.schedule({ ...input, dedupeKey: "holdAB:two" });
      await ctx.cancelJobs("hold_%:");
      await ctx.schedule(input);
    });
    const records = await db.select().from(job);
    expect(records).toHaveLength(3);
    expect(records.filter((row) => row.status === "cancelled")).toHaveLength(1);
  });
  it("keeps events and scheduled jobs atomic with the enclosing transaction", async () => {
    cleanup.push(registerEventHandler("light.switched", async (ctx) => {
      await ctx.schedule({ type: "test.atomic", payload: {}, runAt: ctx.now, dedupeKey: "atomic" });
      throw new Error("rollback");
    }));
    await expect(withCtx({ db }, (ctx) => ctx.emit("light.switched", { on: true }))).rejects.toThrow("rollback");
    expect(await db.select().from(job)).toHaveLength(0);
    expect(await db.select().from(eventLog)).toHaveLength(0);
  });
});
