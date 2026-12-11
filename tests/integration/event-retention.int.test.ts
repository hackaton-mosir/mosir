import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { withCtx } from "@/src/core/ctx";
import { newId } from "@/src/core/ids";
import { runDueJobs } from "@/src/core/jobs";
import { bootstrap } from "@/src/composition";
import { alert, damageReport, eventLog, job, occurrence } from "@/src/db/schema";
import { runSeed } from "@/src/db/seed";
import { ensureEventLogRetention, retainEventLog } from "@/src/modules/dispatch";
import { setupTestDb, truncateAll } from "./helpers/db";

const db = setupTestDb();
const now = new Date("2026-12-11T12:00Z");
const cutoff = new Date(+now - 400 * 86400000);
afterEach(() => vi.unstubAllEnvs());
beforeEach(async () => { await truncateAll(db); await runSeed(db); });

test("deletes strictly older events, retains boundary/demo history and schedules next engine-day sweep", async () => {
  const [old, boundary, recent] = await db.insert(eventLog).values([
    { type: "test.old", payload: {}, occurredAt: new Date(+cutoff - 1), correlationId: newId() },
    { type: "test.boundary", payload: {}, occurredAt: cutoff, correlationId: newId() },
    { type: "test.recent", payload: {}, occurredAt: now, correlationId: newId() },
  ]).returning();
  const before = await db.select({ id: eventLog.id }).from(eventLog).where(eq(eventLog.type, "occurrence.ended"));
  await withCtx({ db, now }, retainEventLog);
  expect(await db.select().from(eventLog).where(eq(eventLog.id, old.id))).toHaveLength(0);
  for (const id of [boundary.id, recent.id]) expect(await db.select().from(eventLog).where(eq(eventLog.id, id))).toHaveLength(1);
  expect(await db.select({ id: eventLog.id }).from(eventLog).where(eq(eventLog.type, "occurrence.ended"))).toEqual(before);
  const [scheduled] = await db.select().from(job).where(eq(job.type, "dispatch.retain_event_log"));
  expect(scheduled.runAt).toEqual(new Date(+now + 86400000));
});

test("open alerts and damage reports preserve logically linked evidence, resolved alerts allow deletion", async () => {
  const [source] = await db.select().from(eventLog).where(eq(eventLog.type, "occurrence.ended")).limit(1);
  const [term] = await db.select().from(occurrence).where(eq(occurrence.id, source.payload.occurrenceId as string));
  const facilityId = source.facilityId!;
  const alertId = newId(), resolvedId = newId(), reportId = newId();
  await db.insert(alert).values([
    { id: alertId, facilityId, type: "DAMAGE", severity: "warning", openedAt: cutoff },
    { id: resolvedId, facilityId, type: "OFFLINE", severity: "warning", openedAt: cutoff, status: "resolved" },
  ]);
  await db.insert(damageReport).values({ id: reportId, facilityId, occurrenceId: term.id, reportedAt: cutoff,
    description: "Siatka", photo: Buffer.from([1]), photoType: "image/png" });
  const [open, resolved, damage, bookingEvidence] = await db.insert(eventLog).values([
    { type: "alert.opened", payload: { alertId }, occurredAt: new Date(+cutoff - 1), correlationId: newId() },
    { type: "alert.opened", payload: { alertId: resolvedId }, occurredAt: new Date(+cutoff - 1), correlationId: newId() },
    { type: "incident.damage_reported", facilityId, subjectId: reportId, payload: { reportId }, occurredAt: new Date(+cutoff - 1), correlationId: newId() },
    { type: "reservation.confirmed", facilityId, subjectId: term.reservationId, payload: {}, occurredAt: new Date(+cutoff - 1), correlationId: newId() },
  ]).returning();
  await withCtx({ db, now }, retainEventLog);
  for (const id of [open.id, damage.id, bookingEvidence.id]) expect(await db.select().from(eventLog).where(eq(eventLog.id, id))).toHaveLength(1);
  expect(await db.select().from(eventLog).where(eq(eventLog.id, resolved.id))).toHaveLength(0);
  await db.update(alert).set({ status: "resolved" }).where(eq(alert.id, alertId));
  await withCtx({ db, now }, retainEventLog);
  expect(await db.select().from(eventLog).where(eq(eventLog.id, open.id))).toHaveLength(0);
  for (const id of [damage.id, bookingEvidence.id]) expect(await db.select().from(eventLog).where(eq(eventLog.id, id))).toHaveLength(1);
});

test("worker bootstrap is idempotent and registered sweep executes on the engine clock", async () => {
  bootstrap();
  await withCtx({ db, now }, ensureEventLogRetention);
  await withCtx({ db, now }, ensureEventLogRetention);
  expect(await db.select().from(job).where(eq(job.type, "dispatch.retain_event_log"))).toHaveLength(1);
  await runDueJobs(new Date("2026-12-10T12:00Z"), { db });
  expect((await db.select().from(job).where(eq(job.type, "dispatch.retain_event_log")))[0].status).toBe("pending");
  await runDueJobs(now, { db });
  const rows = await db.select().from(job).where(eq(job.type, "dispatch.retain_event_log"));
  expect(rows.map(row => row.status).sort()).toEqual(["done", "pending"]);
});

test("configured retention uses engine time instead of wall time", async () => {
  vi.stubEnv("EVENT_LOG_RETENTION_DAYS", "30");
  const [row] = await db.insert(eventLog).values({ type: "test.configured", payload: {},
    occurredAt: new Date(+now - 31 * 86400000), correlationId: newId() }).returning();
  await withCtx({ db, now: new Date(+now - 2 * 86400000) }, retainEventLog);
  expect(await db.select().from(eventLog).where(eq(eventLog.id, row.id))).toHaveLength(1);
  await withCtx({ db, now }, retainEventLog);
  expect(await db.select().from(eventLog).where(eq(eventLog.id, row.id))).toHaveLength(0);
});
