import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { bootstrap } from "@/src/composition";
import { withCtx } from "@/src/core/ctx";
import { runDueJobs } from "@/src/core/jobs";
import { advance, wallNowMs } from "@/src/core/clock";
import { newId } from "@/src/core/ids";
import { getEnv } from "@/src/core/env";
import { devMailbox, engineClock, eventLog, job, payment, planVersion, reservation } from "@/src/db/schema";
import { DevInboxTransport, setManageTokenProvider, setReservationContactProvider, setTicketProvider, type ReservationContact, type Ticket } from "@/src/modules/notify";
import { setupTestDb, truncateAll } from "./helpers/db";
import { createFacility } from "./helpers/fixtures";

const db = setupTestDb();
const base = new Date("2026-12-15T16:00:00Z");
const reservationId = newId(), occurrenceId = newId();
const occurrence = { id: occurrenceId, start: "2026-12-15T19:00:00.000Z", end: "2026-12-15T20:00:00.000Z" };
let contact: ReservationContact | null;
let ticket: Ticket | null;
beforeAll(bootstrap);
afterEach(() => vi.unstubAllEnvs());
beforeEach(async () => {
  await truncateAll(db);
  await db.insert(engineClock).values({ id: 1, offsetMs: base.getTime() - wallNowMs() });
  contact = { email: "customer@example.org", shortCode: "ABC123", facilityName: "Orlik Husarska", address: "ul. Husarska, Lublin", occurrences: [occurrence], amount: 12000 };
  ticket = { pin: "927463", windows: [{ from: "2026-12-15T18:55:00.000Z", to: "2026-12-15T20:05:00.000Z" }], entryPath: ["Brama — wpisz PIN", "Zaplecze sanitarne — wpisz PIN"] };
  setReservationContactProvider(async () => contact);
  setTicketProvider(async () => ticket);
  setManageTokenProvider(async () => "private-customer-key");
});
it("I-N1: renders the PIN only in the inbox and never persists it in events or job payloads", async () => {
  await withCtx({ db, now: base }, (ctx) => ctx.emit("reservation.confirmed", { reservationId, occurrences: [occurrence] }));
  const jobs = await db.select().from(job);
  expect(jobs.filter((entry) => entry.payload.kind === "reminder")).toMatchObject([{ runAt: new Date("2026-12-15T17:00:00Z") }]);
  expect(await runDueJobs(base, { db })).toBe(1);
  const messages = await db.select().from(devMailbox);
  expect(messages).toHaveLength(1);
  expect(messages[0]).toMatchObject({ to: "customer@example.org" });
  expect(messages[0].sentAt.getTime() - base.getTime()).toBeLessThan(1000);
  expect(messages[0].body).toContain("PIN: 927463");
  expect(messages[0].body).toContain("http://localhost:3000/r/private-customer-key");
  expect(messages[0].body).toContain("wt 15 gru, 20:00–21:00");
  const events = JSON.stringify(await db.select().from(eventLog));
  const payloads = JSON.stringify((await db.select().from(job)).map((record) => record.payload));
  for (const data of [events, payloads]) { expect(data).not.toContain("927463"); expect(data).not.toContain("customer@example.org"); }
  expect(events).not.toContain("private-customer-key");
  expect(payloads).not.toContain("private-customer-key");
  // Providers and events can serialize the same ISO instant with different precision.
  contact!.occurrences[0] = { start: "2026-12-15T19:00:00Z", end: "2026-12-15T20:00:00Z" };
  await advance(61, db);
  const reminder = (await db.select().from(devMailbox)).find((message) => message.subject.includes("Przypomnienie"));
  expect(reminder?.sentAt).toEqual(new Date("2026-12-15T17:00:00Z"));
});
it("does not schedule reminders for starts at most two hours away", async () => {
  await withCtx({ db, now: base }, (ctx) => ctx.emit("reservation.confirmed", { reservationId, occurrences: [{ ...occurrence, start: "2026-12-15T18:00:00Z" }] }));
  expect((await db.select().from(job)).filter((entry) => entry.payload.kind === "reminder")).toHaveLength(0);
});
it.each([null, ""])("skips anonymised/missing email (%s) when sending", async (email) => {
  contact!.email = email;
  await withCtx({ db, now: base }, (ctx) => ctx.emit("reservation.confirmed", { reservationId, occurrences: [occurrence] }));
  await runDueJobs(base, { db });
  expect(await db.select().from(devMailbox)).toHaveLength(0);
  expect((await db.select().from(job)).filter((entry) => entry.status === "done")).toHaveLength(1);
});
it("skips missing reservation and revoked tickets at send time", async () => {
  contact = null;
  await withCtx({ db, now: base }, (ctx) => ctx.emit("reservation.expired", { reservationId, reason: "no_payment" }));
  await runDueJobs(base, { db });
  expect(await db.select().from(devMailbox)).toHaveLength(0);
  contact = { email: "customer@example.org", shortCode: "ABC123", facilityName: "Orlik", address: "Lublin", occurrences: [occurrence], amount: 1000 };
  ticket = null;
  await withCtx({ db, now: base }, (ctx) => ctx.emit("reservation.confirmed", { reservationId, occurrences: [occurrence] }));
  await runDueJobs(base, { db });
  expect(await db.select().from(devMailbox)).toHaveLength(0);
});
it("queues expired, conflicted and cancelled mails and cancels their pending reminders", async () => {
  await withCtx({ db, now: base }, async (ctx) => {
    await ctx.emit("reservation.confirmed", { reservationId, occurrences: [occurrence] });
    await ctx.emit("reservation.conflicted", { reservationId, occurrenceIds: [occurrenceId] });
    await ctx.emit("reservation.cancelled", { reservationId, occurrenceIds: [occurrenceId], by: "customer", reason: "zmiana planów" });
    await ctx.emit("reservation.expired", { reservationId, reason: "no_payment" });
  });
  const reminders = (await db.select().from(job)).filter((entry) => entry.payload.kind === "reminder");
  expect(reminders).toMatchObject([{ status: "cancelled" }]);
  await runDueJobs(base, { db });
  const subjects = (await db.select().from(devMailbox)).map((mail) => mail.subject).join(" ");
  expect(subjects).toContain("Rezerwacja wygasła"); expect(subjects).toContain("Wybierz nowy termin"); expect(subjects).toContain("Rezerwacja anulowana");
});
it("resolves refund recipients through payment IDs and queues one refund mail", async () => {
  const { facilityId, resourceId } = await createFacility(db);
  const versionId = newId(), paymentId = newId();
  await db.insert(planVersion).values({ id: versionId, facilityId, number: 1, yaml: "", compiled: {} });
  await db.insert(reservation).values({ id: reservationId, facilityId, resourceId, planVersionId: versionId, type: "single", status: "confirmed",
    email: "customer@example.org", emailHash: "email-hash", priceAmount: 12000, pricingVersion: "1", manageTokenHash: "hash", manageTokenExpiresAt: new Date("2027-01-01T00:00:00Z"), idempotencyKey: newId() });
  await db.insert(payment).values({ id: paymentId, reservationId, provider: "mock", amount: 12000, status: "refunded", expiresAt: base });
  await withCtx({ db, now: base }, (ctx) => ctx.emit("payment.refunded", { refundId: newId(), paymentId, amount: 12000, reason: "cancelled" }));
  await runDueJobs(base, { db });
  expect((await db.select().from(devMailbox))[0].subject).toContain("Zwrot płatności");
});
it("rebooking replaces the old reminder and queues a fresh ticket and reminder", async () => {
  const replacement = { ...occurrence, id: newId(), start: "2026-12-16T19:00:00.000Z", end: "2026-12-16T20:00:00.000Z" };
  await withCtx({ db, now: base }, async (ctx) => {
    await ctx.emit("reservation.confirmed", { reservationId, occurrences: [occurrence] });
    await ctx.emit("occurrence.rebooked", { reservationId, oldOccurrenceId: occurrenceId, newOccurrence: replacement });
  });
  const jobs = await db.select().from(job);
  expect(jobs.filter((entry) => entry.payload.kind === "reminder" && entry.status === "pending"))
    .toMatchObject([{ payload: { occurrenceIds: [replacement.id] }, runAt: new Date("2026-12-16T17:00:00Z") }]);
  expect(jobs.filter((entry) => entry.payload.kind === "reminder" && entry.status === "cancelled")).toHaveLength(1);
  expect(jobs.filter((entry) => entry.payload.kind === "ticket")).toHaveLength(2);
});
it("retries instead of sending an unusable manage link when the token can't be resolved", async () => {
  setManageTokenProvider(async () => null);
  await withCtx({ db, now: base }, (ctx) => ctx.emit("reservation.expired", { reservationId, reason: "no_payment" }));
  await runDueJobs(base, { db });
  expect(await db.select().from(devMailbox)).toHaveLength(0);
  expect((await db.select().from(job).where(eq(job.type, "notify.send")))[0]).toMatchObject({ attempts: 1, status: "pending" });
});
it("does not persist rendered mail/PINs through the dev inbox when demo modules are disabled", async () => {
  for (const [key, value] of Object.entries(getEnv())) vi.stubEnv(key, value);
  vi.stubEnv("DEV_MODULES", "0");
  await expect(new DevInboxTransport().send(db, { to: "customer@example.org", subject: "ticket", body: "PIN: 927463", sentAt: base })).rejects.toThrow("disabled");
  expect(await db.select().from(devMailbox)).toHaveLength(0);
});
