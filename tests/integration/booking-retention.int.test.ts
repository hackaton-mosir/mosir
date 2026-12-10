import { beforeAll, beforeEach, expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { and, eq } from "drizzle-orm";
import { bootstrap } from "@/src/composition";
import { advance, now, setClock } from "@/src/core/clock";
import { withCtx } from "@/src/core/ctx";
import { newId } from "@/src/core/ids";
import { runDueJobs } from "@/src/core/jobs";
import { devMailbox, eventLog, job, mockGatewaySession, occurrence, payment, reservation } from "@/src/db/schema";
import { cancel, findByToken, hold, manageView, seriesPreview } from "@/src/modules/booking";
import { ensureSimDevices } from "@/src/modules/access";
import { createMockProvider, createPaymentSession, gatewayPay, processWebhook } from "@/src/modules/payments";
import { getReservation } from "@/src/server/portal";
import { describeEvent } from "@/src/modules/dispatch";
import { setupTestDb, truncateAll } from "./helpers/db";
import { demoNow, seedDemoStructure } from "./helpers/demo";

const db = setupTestDb();
const RETENTION_MINUTES = 30 * 24 * 60;
beforeAll(bootstrap);
beforeEach(async () => {
  await truncateAll(db);
  const seed = await seedDemoStructure(db);
  await db.transaction(async tx => { for (const id of Object.values(seed.facilities)) await ensureSimDevices(tx, id); });
  await setClock(demoNow, db);
});
const create = (start = "2026-12-15T18:00:00Z") => withCtx({ db, now: demoNow }, ctx => hold(ctx, {
  type: "single", facilitySlug: "orlik-husarska", start, slots: 1,
  email: "retention@example.test", termsAccepted: true,
}, { idempotencyKey: newId() }));
async function pay(held: Awaited<ReturnType<typeof create>>) {
  const session = await createPaymentSession(db, held.reservationId, { returnUrl: held.manageUrl });
  if (!session) throw new Error("Missing gateway session");
  await gatewayPay(session.paymentUrl.split("/").at(-1)!, db,
    (_url, body, headers) => processWebhook(db, createMockProvider(db), body, headers));
}
const rowFor = async (id: string) => (await db.select().from(reservation).where(eq(reservation.id, id)))[0];
const retentionJobs = (id: string) => db.select().from(job).where(eq(job.dedupeKey, `anonymise:${id}`));

test("confirmed → end + 30 days: atomically erases contact/mail/link, keeps reporting data and never sends again", async () => {
  const old = await create(), young = await create("2026-12-16T18:00:00Z");
  await pay(old); await pay(young);
  const before = await rowFor(old.reservationId);
  const paymentBefore = await db.select().from(payment).where(eq(payment.reservationId, old.reservationId));
  await advance(RETENTION_MINUTES + 180 - 1, db);
  expect((await rowFor(old.reservationId)).email).toBe(before.email);
  expect((await rowFor(young.reservationId)).email).toBe(before.email);
  const occurrencesBefore = await db.select().from(occurrence).where(eq(occurrence.reservationId, old.reservationId));
  expect(occurrencesBefore[0].status).toBe("completed");
  const completedBefore = await rowFor(old.reservationId);
  expect((await db.select().from(devMailbox)).some(mail => mail.body.includes(old.manageUrl))).toBe(true);
  await advance(2, db);
  const after = await rowFor(old.reservationId);
  expect(after).toEqual({ ...completedBefore, email: null });
  expect(after.emailHash).toBe(before.emailHash);
  expect(after.emailHash).toMatch(/^[a-f0-9]{64}$/);
  expect(after).toMatchObject({ priceAmount: before.priceAmount, pricingVersion: before.pricingVersion, status: "completed" });
  expect(await db.select().from(occurrence).where(eq(occurrence.reservationId, old.reservationId))).toEqual(occurrencesBefore);
  expect(await db.select().from(payment).where(eq(payment.reservationId, old.reservationId))).toEqual(paymentBefore);
  const mailbox = await db.select().from(devMailbox);
  expect(mailbox.some(mail => mail.body.includes(old.manageUrl))).toBe(false);
  expect(mailbox.some(mail => mail.body.includes(young.manageUrl))).toBe(true); // Same email, separate retention windows.
  expect((await rowFor(young.reservationId)).email).toBe(before.email);
  const sessions = await db.select().from(mockGatewaySession);
  expect(sessions.find(s => s.id === paymentBefore[0].id)?.returnUrl).toBe("/");
  expect(sessions.some(s => s.returnUrl === young.manageUrl)).toBe(true);
  const events = await db.select().from(eventLog).where(eq(eventLog.type, "reservation.anonymised"));
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({ payload: { reservationId: old.reservationId }, occurredAt: new Date("2027-01-14T19:00:00Z") });
  expect(describeEvent(events[0]).text).toBe("Zanonimizowano dane osobowe rezerwacji");

  const token = old.manageUrl.slice(3);
  const view = await withCtx({ db }, ctx => manageView(ctx, token));
  expect(view).toMatchObject({ reservation: { anonymised: true }, actions: { pay: false, cancel: { allowed: false } } });
  expect(view.ticket).toBeUndefined();
  expect(await getReservation(token)).toMatchObject({ anonymised: true, pin: "" });
  await expect(withCtx({ db }, ctx => findByToken(ctx, token))).rejects.toMatchObject({ code: "reservation_anonymised" });

  const [finished] = await retentionJobs(old.reservationId);
  await withCtx({ db }, async ctx => {
    await ctx.schedule({ type: "booking.anonymise", payload: finished.payload, runAt: ctx.now, dedupeKey: finished.dedupeKey! });
    await ctx.schedule({ type: "notify.send", payload: { kind: "refunded", reservationId: old.reservationId }, runAt: ctx.now });
  });
  await runDueJobs(await now(db), { db });
  expect(await db.select().from(devMailbox)).toEqual(mailbox);
  expect(await db.select().from(eventLog).where(eq(eventLog.type, "reservation.anonymised"))).toHaveLength(1);
  expect((await retentionJobs(old.reservationId)).every(record => record.status === "done")).toBe(true);
  expect(await db.select().from(job).where(eq(job.status, "failed"))).toHaveLength(0);
});

test("never-used expired and cancelled reservations retain data for 30 days after transition, not their future slot", async () => {
  const expired = await create("2026-12-16T18:00:00Z");
  const cancelled = await create("2026-12-17T18:00:00Z");
  await pay(cancelled);
  await withCtx({ db, now: demoNow }, ctx => cancel(ctx, cancelled.manageUrl.slice(3)));
  await advance(16, db);
  expect(await rowFor(expired.reservationId)).toMatchObject({ status: "expired", email: "retention@example.test" });
  expect((await retentionJobs(expired.reservationId))[0].runAt).toEqual(new Date("2027-01-14T16:15:00Z"));
  expect((await retentionJobs(cancelled.reservationId))[0].runAt).toEqual(new Date("2027-01-14T16:00:00Z"));
  await advance(RETENTION_MINUTES - 17, db);
  expect((await rowFor(cancelled.reservationId)).email).not.toBeNull();
  await advance(2, db);
  expect((await rowFor(cancelled.reservationId)).email).toBeNull();
  expect((await rowFor(expired.reservationId)).email).not.toBeNull();
  await advance(15, db);
  expect((await rowFor(expired.reservationId)).email).toBeNull();
  expect(await db.select().from(job).where(eq(job.status, "failed"))).toHaveLength(0);
});

test("a recurring series waits for its last actual occurrence; partial cancellation does not start retention", async () => {
  const request = { weekdays: [2, 4], timeFrom: "18:00", slots: 1, dateFrom: "2026-12-15", dateTo: "2027-01-28" };
  const preview = await withCtx({ db, now: demoNow }, ctx => seriesPreview(ctx, "sala-husarska", request));
  const series = await withCtx({ db, now: demoNow }, ctx => hold(ctx, {
    ...request, type: "recurring", facilitySlug: "sala-husarska", email: "retention@example.test", termsAccepted: true,
    expectedStarts: preview.occurrences.filter(o => o.state === "free").map(o => o.start),
  }, { idempotencyKey: newId() }));
  await pay(series);
  await withCtx({ db, now: demoNow }, ctx => cancel(ctx, series.manageUrl.slice(3), [series.occurrences.at(-1)!.id]));
  expect(await retentionJobs(series.reservationId)).toHaveLength(0);
  await advance(RETENTION_MINUTES + 1, db);
  expect(await retentionJobs(series.reservationId)).toHaveLength(0);
  expect((await rowFor(series.reservationId)).email).not.toBeNull();
  await setClock(new Date("2027-02-25T18:30:01Z"), db);
  expect((await rowFor(series.reservationId)).email).toBeNull();
  const [retention] = await retentionJobs(series.reservationId);
  expect(retention.runAt).toEqual(new Date("2027-02-25T18:30:00Z")); // Jan 28 was cancelled; Jan 26 is the last actual term.
});

test("truncate/reset removes old timers and the regular booking lifecycle recreates retention", async () => {
  const old = await create();
  await advance(16, db);
  expect(await retentionJobs(old.reservationId)).toHaveLength(1);
  await truncateAll(db);
  await seedDemoStructure(db);
  await setClock(demoNow, db);
  expect(await retentionJobs(old.reservationId)).toHaveLength(0);
  const fresh = await create();
  await advance(16, db);
  expect(await retentionJobs(fresh.reservationId)).toHaveLength(1);
  await advance(RETENTION_MINUTES, db);
  expect((await rowFor(fresh.reservationId)).email).toBeNull();
  expect(await db.select().from(eventLog).where(and(eq(eventLog.type, "reservation.anonymised"), eq(eventLog.subjectId, old.reservationId)))).toHaveLength(0);
});
