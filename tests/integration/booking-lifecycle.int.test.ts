import { beforeAll, beforeEach, expect, test } from "vitest";
import { and, eq } from "drizzle-orm";
import { bootstrap } from "@/src/composition";
import { withCtx } from "@/src/core/ctx";
import { advance, setClock } from "@/src/core/clock";
import { newId } from "@/src/core/ids";
import { hold, manageView, cancel, currentAndNext, setConfirmationStep } from "@/src/modules/booking";
import { freeSlots } from "@/src/modules/calendar";
import { calendarEntry, eventLog, job, occurrence, reservation } from "@/src/db/schema";
import { setupTestDb, truncateAll } from "./helpers/db";
import { demoNow, seedDemoStructure } from "./helpers/demo";
const db = setupTestDb();
let seed: Awaited<ReturnType<typeof seedDemoStructure>>;
beforeAll(() => bootstrap());
beforeEach(async () => { await truncateAll(db); seed = await seedDemoStructure(db); await setClock(demoNow, db); });
const create = (start = "2026-12-15T18:00:00Z") => withCtx({ db, now: demoNow }, (ctx) => hold(ctx, { type: "single", facilitySlug: "orlik-husarska", start, slots: 1, email: "resident@example.test", termsAccepted: true }, { idempotencyKey: newId() }));
const pay = (reservationId: string, now: Date) => withCtx({ db, now }, (ctx) => ctx.emit("payment.succeeded", { reservationId, paymentId: newId() }));
test("I-R6: advancing 15 minutes expires reservation and releases availability", async () => {
  const held = await create();
  await advance(15, db);
  const [row] = await db.select().from(reservation).where(eq(reservation.id, held.reservationId));
  expect(row.status).toBe("expired");
  expect(await db.select().from(calendarEntry).where(and(eq(calendarEntry.layer, 1), eq(calendarEntry.active, true)))).toHaveLength(0);
  const slots = await withCtx({ db, now: new Date("2026-12-15T16:15:00Z") }, (ctx) => freeSlots(ctx, seed.facilities["orlik-husarska"], "2026-12-15", 1));
  expect(slots[0].slots.find((slot) => slot.start.toISOString() === held.occurrences[0].start)?.state).toBe("free");
  expect((await withCtx({ db, now: demoNow }, (ctx) => manageView(ctx, held.manageUrl.split("/").at(-1)!))).reservation.expiredReason).toBe("no_payment");
});
test("I-R7: payment before expiry confirms, cancels hold job and completes at the end", async () => {
  const held = await create();
  await pay(held.reservationId, new Date("2026-12-15T16:14:59Z"));
  const [row] = await db.select().from(reservation).where(eq(reservation.id, held.reservationId));
  expect(row).toMatchObject({ status: "confirmed", holdExpiresAt: null });
  const [alarm] = await db.select().from(job).where(eq(job.dedupeKey, `hold:${held.reservationId}`));
  expect(alarm.status).toBe("cancelled");
  expect((await db.select().from(calendarEntry).where(eq(calendarEntry.layer, 1)))[0].expiresAt).toBeNull();
  await advance(15, db);
  expect((await db.select().from(reservation))[0].status).toBe("confirmed");
  expect((await withCtx({ db, now: new Date("2026-12-15T18:30:00Z") }, (ctx) => currentAndNext(ctx, seed.facilities["orlik-husarska"]))).current?.shortCode).toBe(held.shortCode);
  await setClock(new Date("2026-12-15T19:00:00Z"), db);
  expect((await db.select().from(reservation))[0].status).toBe("completed");
  expect((await db.select().from(occurrence))[0].status).toBe("completed");
});
test("I-R8: payment at/after expiry is rejected and never revives a reservation", async () => {
  const held = await create();
  await pay(held.reservationId, new Date("2026-12-15T16:15:00Z"));
  await advance(15, db);
  await pay(held.reservationId, new Date("2026-12-15T16:16:00Z"));
  expect((await db.select().from(reservation))[0].status).toBe("expired");
  const rejected = await db.select().from(eventLog).where(eq(eventLog.type, "reservation.payment_rejected"));
  expect(rejected).toHaveLength(2);
  expect(rejected.every((event) => event.payload.reason === "late_payment")).toBe(true);
});
test("a repeated payment event is rejected as duplicate without rescheduling completion", async () => {
  const held = await create();
  await pay(held.reservationId, demoNow);
  await pay(held.reservationId, demoNow);
  expect(await db.select().from(eventLog).where(eq(eventLog.type, "reservation.confirmed"))).toHaveLength(1);
  expect((await db.select().from(eventLog).where(eq(eventLog.type, "reservation.payment_rejected")))[0].payload.reason).toBe("duplicate");
});
test("cancellation respects the deadline and releases a paid future reservation", async () => {
  const imminent = await create();
  await pay(imminent.reservationId, demoNow);
  await expect(withCtx({ db, now: demoNow }, (ctx) => cancel(ctx, imminent.manageUrl.split("/").at(-1)!))).rejects.toMatchObject({ code: "too_late" });
  const future = await create("2026-12-17T18:00:00Z");
  await pay(future.reservationId, demoNow);
  const result = await withCtx({ db, now: demoNow }, (ctx) => cancel(ctx, future.manageUrl.split("/").at(-1)!));
  expect(result.refundAmount).toBe(future.amount);
  expect((await db.select().from(reservation).where(eq(reservation.id, future.reservationId)))[0].status).toBe("cancelled");
});

test("confirmation port failure rolls back the hold and all its calendar rows", async () => {
  setConfirmationStep({ start: async () => { throw new Error("payment setup failed"); } });
  try { await expect(create()).rejects.toThrow("payment setup failed"); }
  finally { setConfirmationStep({ start: async () => {} }); }
  expect(await db.select().from(reservation)).toHaveLength(0);
  expect(await db.select().from(occurrence)).toHaveLength(0);
  expect(await db.select().from(calendarEntry).where(eq(calendarEntry.layer, 1))).toHaveLength(0);
  expect(await db.select().from(job).where(eq(job.type, "booking.hold_expired"))).toHaveLength(0);
});
test("payment and expiry racing at the same business instant cannot confirm", async () => {
  const held = await create();
  const atExpiry = new Date("2026-12-15T16:15:00Z");
  await Promise.all([advance(15, db), pay(held.reservationId, atExpiry)]);
  expect((await db.select().from(reservation))[0].status).toBe("expired");
  expect(await db.select().from(eventLog).where(eq(eventLog.type, "reservation.confirmed"))).toHaveLength(0);
  expect((await db.select().from(eventLog).where(eq(eventLog.type, "reservation.payment_rejected")))[0].payload.reason).toBe("late_payment");
});
