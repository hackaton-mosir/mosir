import { beforeAll, beforeEach, expect, test } from "vitest";
import { and, eq } from "drizzle-orm";
import { bootstrap } from "@/src/composition";
import { withCtx } from "@/src/core/ctx";
import { newId } from "@/src/core/ids";
import { runDueJobs } from "@/src/core/jobs";
import { overlaps } from "@/src/core/time";
import { hold, manageView, rebook, refundOccurrence } from "@/src/modules/booking";
import { getSettings, putSetting } from "@/src/modules/settings";
import { calendarEntry, eventLog, job, occurrence, reservation } from "@/src/db/schema";
import { setupTestDb, truncateAll } from "./helpers/db";
import { demoNow, seedDemoStructure } from "./helpers/demo";
const db = setupTestDb();
let seed: Awaited<ReturnType<typeof seedDemoStructure>>;
beforeAll(() => bootstrap());
beforeEach(async () => { await truncateAll(db); seed = await seedDemoStructure(db); });
const create = () => withCtx({ db, now: demoNow }, (ctx) => hold(ctx, { type: "single", facilitySlug: "sala-husarska", start: "2026-12-19T09:00:00Z", slots: 1, email: "resident@example.test", termsAccepted: true }, { idempotencyKey: newId() }));
const pay = (reservationId: string) => withCtx({ db, now: demoNow }, (ctx) => ctx.emit("payment.succeeded", { reservationId, paymentId: newId() }));
async function block() {
  return withCtx({ db, now: demoNow }, async (ctx) => {
    const actor = { id: seed.users.sp31, role: "school_admin" as const, schoolId: seed.schools["sp-31"] };
    const setting = (await getSettings(ctx, seed.facilities["sala-husarska"], actor)).find((item) => item.key === "blokady_szkoly")!;
    return putSetting(ctx, { facilityId: seed.facilities["sala-husarska"], key: setting.key, expectedVersion: setting.version, actor,
      value: [...setting.value as unknown[], { from: "2026-12-19T09:00", to: "2026-12-19T14:00", note_public: "Dzień otwarty" }] });
  });
}
const token = (manageUrl: string) => manageUrl.split("/").at(-1)!;
test("I-K3/I-K5: school block conflicts paid occurrence before insert and proposals exclude the new block", async () => {
  const held = await create();
  await pay(held.reservationId);
  expect(await block()).toEqual({ version: 2, conflicts: 1 });
  expect((await db.select().from(occurrence))[0].status).toBe("conflicted");
  expect(await db.select().from(calendarEntry).where(and(eq(calendarEntry.layer, 1), eq(calendarEntry.active, true)))).toHaveLength(0);
  expect(await db.select().from(eventLog).where(eq(eventLog.type, "reservation.conflicted"))).toHaveLength(1);
  const view = await withCtx({ db, now: demoNow }, (ctx) => manageView(ctx, token(held.manageUrl)));
  const proposals = view.occurrences[0].conflict!.proposals;
  expect(proposals).toHaveLength(3);
  for (const proposal of proposals) expect(overlaps(new Date(proposal.start), new Date(proposal.end), new Date("2026-12-19T08:00:00Z"), new Date("2026-12-19T13:00:00Z"))).toBe(false);
});
test("I-K4: school block affects only one paid occurrence of a recurring reservation", async () => {
  const held = await withCtx({ db, now: demoNow }, (ctx) => hold(ctx, { type: "recurring", facilitySlug: "sala-husarska", email: "club@example.test", termsAccepted: true,
    weekdays: [6], timeFrom: "10:00", slots: 1, dateFrom: "2026-12-19", dateTo: "2026-12-26", expectedStarts: ["2026-12-19T09:00:00Z", "2026-12-26T09:00:00Z"] }, { idempotencyKey: newId() }));
  await pay(held.reservationId);
  await block();
  const items = await db.select().from(occurrence).orderBy(occurrence.startsAt);
  expect(items.map((item) => item.status)).toEqual(["conflicted", "active"]);
  expect((await db.select().from(reservation))[0].status).toBe("confirmed");
});
test("a school block expires the entire unpaid hold and rejects a later payment", async () => {
  const held = await create();
  await block();
  expect((await db.select().from(reservation))[0]).toMatchObject({ status: "expired", cancelReason: "school_block" });
  await pay(held.reservationId);
  expect((await db.select().from(eventLog).where(eq(eventLog.type, "reservation.payment_rejected")))[0].payload.reason).toBe("late_payment");
});
test("I-K6: rebook links the old occurrence, occupies a valid replacement and emits the grant update event", async () => {
  const held = await create();
  await pay(held.reservationId);
  await block();
  const capability = token(held.manageUrl);
  const previous = await withCtx({ db, now: demoNow }, (ctx) => manageView(ctx, capability));
  const start = previous.occurrences[0].conflict!.proposals[0].start;
  const result = await withCtx({ db, now: demoNow }, (ctx) => rebook(ctx, capability, held.occurrences[0].id, start));
  expect(result.occurrences.map((item) => item.status).sort()).toEqual(["active", "rebooked"]);
  const [old] = await db.select().from(occurrence).where(eq(occurrence.id, held.occurrences[0].id));
  expect(old.replacedById).toBeTruthy();
  expect(await db.select().from(eventLog).where(eq(eventLog.type, "occurrence.rebooked"))).toHaveLength(1);
  expect((await db.select().from(job).where(eq(job.dedupeKey, `conflict:${old.id}`)))[0].status).toBe("cancelled");
});
test("I-K7: unresolved conflict refunds exactly the affected occurrence at its start", async () => {
  const held = await create();
  await pay(held.reservationId);
  await block();
  await runDueJobs(new Date("2026-12-19T09:00:00Z"), { db, advanceClock: true });
  expect((await db.select().from(occurrence))[0].status).toBe("refunded");
  expect((await db.select().from(reservation))[0].status).toBe("cancelled");
  const [event] = await db.select().from(eventLog).where(eq(eventLog.type, "reservation.cancelled"));
  expect(event.payload).toMatchObject({ occurrenceIds: [held.occurrences[0].id], reason: "school_block" });
});
test("conflicted occurrence can request a refund explicitly", async () => {
  const held = await create();
  await pay(held.reservationId);
  await block();
  const result = await withCtx({ db, now: demoNow }, (ctx) => refundOccurrence(ctx, token(held.manageUrl), held.occurrences[0].id));
  expect(result.occurrences[0].status).toBe("refunded");
  await expect(withCtx({ db, now: demoNow }, (ctx) => refundOccurrence(ctx, token(held.manageUrl), held.occurrences[0].id))).rejects.toMatchObject({ code: "wrong_status" });
});
const activeBookings = () => db.select().from(calendarEntry).where(and(eq(calendarEntry.layer, 1), eq(calendarEntry.active, true)));
test("customer reschedules an active paid occurrence: old term is released, new one occupied, grant update emitted", async () => {
  const held = await create();
  await pay(held.reservationId);
  const result = await withCtx({ db, now: demoNow }, (ctx) => rebook(ctx, token(held.manageUrl), held.occurrences[0].id, "2026-12-19T10:30:00Z"));
  expect(result.occurrences.map((item) => item.status).sort()).toEqual(["active", "rebooked"]);
  expect(result.occurrences.find((item) => item.status === "active")!.start).toBe("2026-12-19T10:30:00.000Z");
  expect(result.reservation.status).toBe("confirmed");
  const occupied = await activeBookings();
  expect(occupied.map((entry) => entry.startsAt.toISOString())).toEqual(["2026-12-19T10:30:00.000Z"]);
  expect(await db.select().from(eventLog).where(eq(eventLog.type, "occurrence.rebooked"))).toHaveLength(1);
});
test("customer reschedule rejects a taken term and leaves the original untouched", async () => {
  const held = await create();
  await pay(held.reservationId);
  const other = await withCtx({ db, now: demoNow }, (ctx) => hold(ctx, { type: "single", facilitySlug: "sala-husarska", start: "2026-12-19T12:00:00Z", slots: 1, email: "other@example.test", termsAccepted: true }, { idempotencyKey: newId() }));
  expect(other.reservationId).toBeTruthy();
  await expect(withCtx({ db, now: demoNow }, (ctx) => rebook(ctx, token(held.manageUrl), held.occurrences[0].id, "2026-12-19T12:00:00Z"))).rejects.toMatchObject({ code: "slot_taken" });
  expect((await db.select().from(occurrence).where(eq(occurrence.id, held.occurrences[0].id)))[0].status).toBe("active");
});
test("customer cannot reschedule after the cancellation deadline", async () => {
  const held = await create();
  await pay(held.reservationId);
  await expect(withCtx({ db, now: new Date("2026-12-18T12:00:00Z") }, (ctx) => rebook(ctx, token(held.manageUrl), held.occurrences[0].id, "2026-12-19T10:30:00Z")))
    .rejects.toMatchObject({ code: "too_late" });
});
test("unpaid hold cannot be rescheduled", async () => {
  const held = await create();
  await expect(withCtx({ db, now: demoNow }, (ctx) => rebook(ctx, token(held.manageUrl), held.occurrences[0].id, "2026-12-19T10:30:00Z"))).rejects.toMatchObject({ code: "wrong_status" });
});
