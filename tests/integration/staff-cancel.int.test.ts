import { beforeAll, beforeEach, expect, test } from "vitest";
import { and, eq } from "drizzle-orm";
import { bootstrap } from "@/src/composition";
import { now, setClock } from "@/src/core/clock";
import { withCtx } from "@/src/core/ctx";
import { newId } from "@/src/core/ids";
import { runDueJobs } from "@/src/core/jobs";
import { accessGrant, calendarEntry, credentialAssignment, devMailbox, eventLog, job, occurrence, reservation } from "@/src/db/schema";
import { cancel, cancelByStaff, hold, manageView, seriesPreview } from "@/src/modules/booking";
import { ensureSimDevices, simDevices, simKeypad } from "@/src/modules/access";
import { checkPeriods } from "@/src/modules/calendar";
import { describeEvent } from "@/src/modules/dispatch";
import { createMockProvider, createPaymentSession, gatewayPay, paymentStatus, processWebhook } from "@/src/modules/payments";
import { putSetting } from "@/src/modules/settings";
import { setupTestDb, truncateAll } from "./helpers/db";
import { demoNow, seedDemoStructure } from "./helpers/demo";

const db = setupTestDb();
let seed: Awaited<ReturnType<typeof seedDemoStructure>>;
beforeAll(bootstrap);
beforeEach(async () => {
  await truncateAll(db);
  seed = await seedDemoStructure(db);
  await db.transaction(async (tx) => {
    for (const id of Object.values(seed.facilities)) await ensureSimDevices(tx, id);
  });
  await setClock(demoNow, db);
});

const input = { type: "single" as const, facilitySlug: "orlik-husarska", start: "2026-12-15T18:00:00Z", slots: 1, email: "resident@example.test", termsAccepted: true as const };
const create = () => withCtx({ db, now: demoNow }, (ctx) => hold(ctx, input, { idempotencyKey: newId() }));
const staffCancel = (id: string, reason = "Awaria oświetlenia", occurrenceIds?: string[]) => withCtx({ db, actor: { kind: "staff", id: seed.users.operator } }, (ctx) => cancelByStaff(ctx, id, { reason, occurrenceIds }));
async function pay(id: string) {
  const session = await createPaymentSession(db, id);
  await gatewayPay(session!.paymentUrl.split("/").at(-1)!, db, (_url, raw, headers) => processWebhook(db, createMockProvider(db), raw, headers));
}

test("staff cancellation bypasses the customer deadline, refunds in full, frees the slot and revokes installed access", async () => {
  const held = await create();
  await pay(held.reservationId);
  const token = held.manageUrl.split("/").at(-1)!;
  await expect(withCtx({ db }, (ctx) => cancel(ctx, token))).rejects.toMatchObject({ code: "too_late" });
  await setClock(new Date("2026-12-15T17:55:00Z"), db);
  const view = await withCtx({ db }, (ctx) => manageView(ctx, token));
  const locks = (await simDevices(db, input.facilitySlug)).filter((item) => item.kind === "lock");
  for (const lock of locks) expect(await withCtx({ db }, (ctx) => simKeypad(ctx, lock.id, view.ticket!.pin))).toEqual({ result: "opened" });

  expect(await staffCancel(held.reservationId, "  Awaria oświetlenia  ")).toEqual({ refundAmount: held.amount });
  const [cancelled] = await db.select().from(reservation);
  expect(cancelled).toMatchObject({ status: "cancelled", cancelReason: "Awaria oświetlenia" });
  expect((await db.select().from(accessGrant))[0].status).toBe("revoked");
  expect(await db.select().from(calendarEntry).where(and(eq(calendarEntry.layer, 1), eq(calendarEntry.active, true)))).toHaveLength(0);
  const [slot] = await withCtx({ db }, (ctx) => checkPeriods(ctx, cancelled.resourceId, [{ start: new Date(held.occurrences[0].start), end: new Date(held.occurrences[0].end) }]));
  expect(slot.state).toBe("free");

  const [event] = await db.select().from(eventLog).where(eq(eventLog.type, "reservation.cancelled"));
  expect(event).toMatchObject({ actor: { kind: "staff", id: seed.users.operator }, facilityId: seed.facilities[input.facilitySlug], subjectId: held.reservationId,
    payload: { by: "staff", reason: "Awaria oświetlenia", occurrenceIds: [held.occurrences[0].id] } });
  expect(describeEvent(event)).toEqual({ text: "Anulowano rezerwację", severity: "info" });
  await runDueJobs(await now(db), { db });
  // The refund handler queues its receipt at execution time, after the first worker cutoff.
  await runDueJobs(await now(db), { db });
  expect(await paymentStatus(db, held.reservationId)).toEqual({ status: "refunded", refundedAmount: held.amount });
  expect((await db.select().from(credentialAssignment)).every((item) => item.status === "removed")).toBe(true);
  for (const lock of locks) expect(await withCtx({ db }, (ctx) => simKeypad(ctx, lock.id, view.ticket!.pin))).toMatchObject({ result: "rejected" });
  const subjects = (await db.select().from(devMailbox)).map((item) => item.subject);
  expect(subjects.some((subject) => subject.includes("Rezerwacja anulowana"))).toBe(true);
  expect(subjects.some((subject) => subject.includes("Zwrot płatności"))).toBe(true);
  await expect(staffCancel(held.reservationId)).rejects.toMatchObject({ code: "wrong_status" });
  expect(await db.select().from(eventLog).where(eq(eventLog.type, "reservation.cancelled"))).toHaveLength(1);
});

test("cancelling one series term refunds only it and preserves other calendar and access windows", async () => {
  const request = { weekdays: [2, 4], timeFrom: "18:00", slots: 1, dateFrom: "2026-12-15", dateTo: "2027-01-28" };
  const preview = await withCtx({ db }, (ctx) => seriesPreview(ctx, "sala-husarska", request));
  const held = await withCtx({ db }, (ctx) => hold(ctx, { ...request, type: "recurring", facilitySlug: "sala-husarska", email: input.email, termsAccepted: true,
    expectedStarts: preview.occurrences.filter((item) => item.state === "free").map((item) => item.start) }, { idempotencyKey: newId() }));
  await pay(held.reservationId);
  const term = held.occurrences[0];
  expect(await staffCancel(held.reservationId, "Remont szatni", [term.id])).toEqual({ refundAmount: term.amount });
  await runDueJobs(await now(db), { db });
  expect(await paymentStatus(db, held.reservationId)).toEqual({ status: "partially_refunded", refundedAmount: term.amount });
  const view = await withCtx({ db }, (ctx) => manageView(ctx, held.manageUrl.split("/").at(-1)!));
  expect(view.reservation.status).toBe("confirmed");
  expect(view.ticket!.windows).toHaveLength(held.occurrences.length - 1);
  expect(view.occurrences.filter((item) => item.status === "active")).toHaveLength(held.occurrences.length - 1);
  expect((await db.select().from(reservation))[0].cancelReason).toBe("Remont szatni");
  const entries = await db.select().from(calendarEntry).where(eq(calendarEntry.layer, 1));
  expect(entries.filter((item) => item.active)).toHaveLength(held.occurrences.length - 1);
  await expect(staffCancel(held.reservationId, "Ponownie", [term.id])).rejects.toMatchObject({ code: "wrong_status" });
  await expect(staffCancel(held.reservationId, "Obcy termin", [held.occurrences[1].id, newId()])).rejects.toMatchObject({ code: "not_found" });
  expect((await db.select().from(occurrence).where(eq(occurrence.status, "cancelled")))).toHaveLength(1);
  const remaining = held.occurrences.slice(1).reduce((sum, item) => sum + item.amount, 0);
  expect(await staffCancel(held.reservationId)).toEqual({ refundAmount: remaining });
  await runDueJobs(await now(db), { db });
  expect(await paymentStatus(db, held.reservationId)).toEqual({ status: "refunded", refundedAmount: held.amount });
  expect((await db.select().from(accessGrant))[0].status).toBe("revoked");
});

test("staff can cancel a conflicted term and cancel its automatic refund deadline", async () => {
  const held = await create();
  await pay(held.reservationId);
  await withCtx({ db }, (ctx) => putSetting(ctx, { facilityId: seed.facilities[input.facilitySlug], key: "blokady_szkoly", expectedVersion: 1,
    value: [{ from: "2026-12-15T19:00", to: "2026-12-15T20:00", note_public: "Dzień otwarty" }],
    actor: { id: seed.users.sp31, role: "school_admin", schoolId: seed.schools["sp-31"] } }));
  expect((await db.select().from(occurrence))[0].status).toBe("conflicted");
  expect(await staffCancel(held.reservationId, "Odwołanie zajęć", [held.occurrences[0].id])).toEqual({ refundAmount: held.amount });
  expect((await db.select().from(job).where(eq(job.dedupeKey, `conflict:${held.occurrences[0].id}`)))[0].status).toBe("cancelled");
  await runDueJobs(await now(db), { db });
  expect(await paymentStatus(db, held.reservationId)).toEqual({ status: "refunded", refundedAmount: held.amount });
});

test("staff identity, a nonempty reason, existing reservation and confirmed status are required", async () => {
  const held = await create();
  await expect(staffCancel(held.reservationId)).rejects.toMatchObject({ code: "wrong_status" });
  await pay(held.reservationId);
  await expect(withCtx({ db }, (ctx) => cancelByStaff(ctx, held.reservationId, { reason: "Awaria" }))).rejects.toMatchObject({ code: "forbidden" });
  await expect(staffCancel(held.reservationId, " \n ")).rejects.toMatchObject({ code: "validation_failed" });
  await expect(staffCancel(newId())).rejects.toMatchObject({ code: "not_found" });
  await expect(staffCancel(held.reservationId, "Awaria", [])).rejects.toMatchObject({ code: "not_found" });
  expect((await db.select().from(reservation))[0].status).toBe("confirmed");
  expect(await db.select().from(eventLog).where(eq(eventLog.type, "reservation.cancelled"))).toHaveLength(0);
});

test("concurrent staff cancellations refund once and return wrong_status to the loser", async () => {
  const held = await create();
  await pay(held.reservationId);
  const results = await Promise.allSettled([staffCancel(held.reservationId), staffCancel(held.reservationId)]);
  expect(results.filter((item) => item.status === "fulfilled")).toHaveLength(1);
  expect(results.find((item) => item.status === "rejected")).toMatchObject({ reason: { code: "wrong_status" } });
  await runDueJobs(await now(db), { db });
  expect(await paymentStatus(db, held.reservationId)).toEqual({ status: "refunded", refundedAmount: held.amount });
});
