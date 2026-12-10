import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { setupTestDb, truncateAll } from "./helpers/db";
import { accessFixture, fixtureReservation, installTrackB, TEST_NOW } from "./helpers/access-fixtures";
import { withCtx } from "@/src/core/ctx";
import { now } from "@/src/core/clock";
import { registerEventHandler } from "@/src/core/events";
import { runDueJobs } from "@/src/core/jobs";
import { getEnv } from "@/src/core/env";
import { newId } from "@/src/core/ids";
import { accessGrant, eventLog, job, payment, refund, reservation, mockGatewaySession } from "@/src/db/schema";
import { confirmationStep, createPaymentSession, createMockProvider, processWebhook, requestRefund, paymentStatus, gatewayPay, gatewayFail, gatewayResendWebhook, getGatewaySession } from "@/src/modules/payments";
import { signWebhook } from "@/src/modules/payments/domain";

const database = setupTestDb();
let dispose: () => void;
beforeAll(() => { dispose = installTrackB(); });
afterAll(() => dispose());
beforeEach(() => truncateAll(database));
async function prepare() {
  const fixture = await accessFixture(database);
  const booking = await fixtureReservation(database, fixture);
  await booking.emitHeld();
  await withCtx({ db: database, now: TEST_NOW }, ctx => confirmationStep.start(ctx, { reservationId: booking.reservationId, amount: 12000, holdExpiresAt: booking.holdExpiresAt }));
  const session = await createPaymentSession(database, booking.reservationId);
  expect(session?.paymentUrl).toContain("/dev/bramka/");
  const [record] = await database.select().from(payment);
  return { fixture, booking, record };
}
function webhook(externalId: string, amount = 12000, status = "paid") {
  const rawBody = JSON.stringify({ eventId: newId(), externalId, status, amount, currency: "PLN" });
  return { rawBody, headers: new Headers({ "X-Mock-Signature": signWebhook(getEnv().MOCK_GATEWAY_SECRET, rawBody, Math.floor(Date.now() / 1000)) }) };
}
async function post(externalId: string, amount = 12000, status = "paid") {
  const { rawBody, headers } = webhook(externalId, amount, status);
  await processWebhook(database, createMockProvider(database), rawBody, headers);
}
describe("payments", () => {
  it("I-W1 invalid signature is 400 and changes nothing", async () => {
    const { record } = await prepare();
    await expect(processWebhook(database, createMockProvider(database), "{}", new Headers())).rejects.toMatchObject({ code: "invalid_signature", status: 400 });
    expect((await database.select().from(payment))[0].status).toBe("pending");
    expect(await database.select().from(eventLog).where(eq(eventLog.type, "payment.succeeded"))).toHaveLength(0);
    expect(record.externalId).toBeTruthy();
  });
  it("I-W2 repeated webhook confirms once, activates one grant and schedules one ticket", async () => {
    const { record, booking } = await prepare();
    const unbind = registerEventHandler("payment.succeeded", async (ctx, input) => {
      await ctx.tx.update(reservation).set({ status: "confirmed" }).where(eq(reservation.id, input.reservationId));
      await ctx.emit("reservation.confirmed", { reservationId: input.reservationId, occurrences: booking.occurrences });
      await ctx.schedule({ type: "notify.send", payload: { kind: "ticket" }, runAt: ctx.now, dedupeKey: `mail:ticket:${input.reservationId}` });
    });
    try { await post(record.externalId!); await post(record.externalId!); }
    finally { unbind(); }
    expect((await database.select().from(payment))[0].status).toBe("paid");
    expect(await database.select().from(accessGrant).where(eq(accessGrant.status, "active"))).toHaveLength(1);
    expect(await database.select().from(eventLog).where(eq(eventLog.type, "payment.succeeded"))).toHaveLength(1);
    expect(await database.select().from(job).where(eq(job.type, "notify.send"))).toHaveLength(1);
  });
  it("I-W3 amount mismatch is 422 without confirming", async () => {
    const { record } = await prepare();
    await expect(post(record.externalId!, 1)).rejects.toMatchObject({ code: "amount_mismatch", status: 422 });
    expect((await database.select().from(payment))[0].status).toBe("pending");
  });
  it("I-W4 payment after expiry is settled and refunded once as late_payment", async () => {
    const { record } = await prepare();
    await database.update(payment).set({ status: "expired" }).where(eq(payment.id, record.id));
    await post(record.externalId!); await post(record.externalId!);
    expect((await database.select().from(refund))[0]).toMatchObject({ amount: 12000, reason: "late_payment", status: "pending" });
    expect(await database.select().from(refund)).toHaveLength(1);
    await runDueJobs(await now(database), { db: database });
    expect((await database.select().from(payment))[0].status).toBe("refunded");
  });
  it("I-W5 second paid payment is refunded as duplicate, retaining the first", async () => {
    const { record, booking } = await prepare();
    await post(record.externalId!);
    const id = newId();
    const provider = createMockProvider(database);
    const session = await provider.createSession({ paymentId: id, amount: 12000, currency: "PLN", expiresAt: booking.holdExpiresAt, returnUrl: "/", webhookUrl: "/", description: "duplicate" });
    await database.insert(payment).values({ id, reservationId: booking.reservationId, amount: 12000, expiresAt: booking.holdExpiresAt, provider: "mock", externalId: session.externalId });
    await post(session.externalId);
    expect(await paymentStatus(database, booking.reservationId)).toEqual({ status: "paid", refundedAmount: 0 });
    expect(await database.select().from(payment).where(eq(payment.status, "paid"))).toHaveLength(1);
    expect((await database.select().from(refund))[0]).toMatchObject({ paymentId: id, reason: "duplicate" });
    await runDueJobs(await now(database), { db: database });
    expect((await database.select().from(payment).where(eq(payment.id, id)))[0].status).toBe("refunded");
    expect(await paymentStatus(database, booking.reservationId)).toEqual({ status: "paid", refundedAmount: 0 });
  });
  it("reservation.expired expires pending payment and cancels its gateway session", async () => {
    const { record, booking } = await prepare();
    await withCtx({ db: database, now: TEST_NOW }, ctx => ctx.emit("reservation.expired", { reservationId: booking.reservationId, reason: "no_payment" }));
    expect((await database.select().from(payment))[0].status).toBe("expired");
    await runDueJobs(await now(database), { db: database });
    expect((await getGatewaySession(record.id, database)).status).toBe("cancelled");
  });
  it("refund requests are idempotent and total including pending refunds cannot exceed payment", async () => {
    const { record, booking } = await prepare(); await post(record.externalId!);
    const request = { paymentId: record.id, reservationId: booking.reservationId, occurrenceIds: [booking.occurrenceId], amount: 8000, reason: "cancelled" };
    const first = await withCtx({ db: database, now: TEST_NOW }, ctx => requestRefund(ctx, request));
    expect(await withCtx({ db: database, now: TEST_NOW }, ctx => requestRefund(ctx, request))).toBe(first);
    await expect(withCtx({ db: database, now: TEST_NOW }, ctx => requestRefund(ctx, { ...request, reason: "other", amount: 5000 }))).rejects.toMatchObject({ code: "validation_failed" });
  });
  it("handler failure rolls payment and nested events back so webhook retries safely", async () => {
    const { record } = await prepare();
    const unbind = registerEventHandler("payment.succeeded", async () => { throw new Error("handler failed"); });
    try { await expect(post(record.externalId!)).rejects.toThrow("handler failed"); } finally { unbind(); }
    expect((await database.select().from(payment))[0].status).toBe("pending");
    await post(record.externalId!);
    expect((await database.select().from(payment))[0].status).toBe("paid");
  });
  it("gateway uses the injectable signed HTTP sender and business expiry", async () => {
    const { record } = await prepare();
    const sender = async (_url: string, raw: string, headers: Headers) => processWebhook(database, createMockProvider(database), raw, headers);
    await gatewayPay(record.id, database, sender);
    await gatewayResendWebhook(record.id, database, sender);
    expect(await database.select().from(eventLog).where(eq(eventLog.type, "payment.succeeded"))).toHaveLength(1);
    await expect(gatewayFail(record.id, database, sender)).rejects.toMatchObject({ code: "wrong_status" });
    expect(await database.select().from(payment).where(and(eq(payment.id, record.id), eq(payment.status, "paid")))).toHaveLength(1);
    await database.update(mockGatewaySession).set({ expiresAt: new Date(0) }).where(eq(mockGatewaySession.id, record.id));
    await expect(gatewayPay(record.id, database, sender)).rejects.toMatchObject({ code: "hold_expired" });
    await gatewayResendWebhook(record.id, database, sender);
    expect(await database.select().from(eventLog).where(eq(eventLog.type, "payment.succeeded"))).toHaveLength(1);
  });
  it("gateway refuses a payment at expiry without delivering a webhook", async () => {
    const id = newId();
    await createMockProvider(database).createSession({ paymentId: id, amount: 12000, currency: "PLN", expiresAt: new Date(0), returnUrl: "/", webhookUrl: "/", description: "expired" });
    let deliveries = 0;
    await expect(gatewayPay(id, database, async () => { deliveries++; })).rejects.toMatchObject({ code: "hold_expired" });
    expect(deliveries).toBe(0);
    expect((await getGatewaySession(id, database)).status).toBe("expired");
  });
  it("gateway failed webhook changes only pending payment, and repeated delivery is a no-op", async () => {
    const { record } = await prepare();
    const sender = async (_url: string, raw: string, headers: Headers) => processWebhook(database, createMockProvider(database), raw, headers);
    await gatewayFail(record.id, database, sender); await gatewayResendWebhook(record.id, database, sender);
    expect((await database.select().from(payment))[0].status).toBe("failed");
    expect(await database.select().from(eventLog).where(eq(eventLog.type, "payment.failed"))).toHaveLength(1);
    expect(await database.select().from(eventLog).where(eq(eventLog.type, "payment.succeeded"))).toHaveLength(0);
  });
  it("payment-session retries reuse a session and carry the relative manage return URL", async () => {
    const fixture = await accessFixture(database), booking = await fixtureReservation(database, fixture);
    await withCtx({ db: database, now: TEST_NOW }, ctx => confirmationStep.start(ctx, { reservationId: booking.reservationId, amount: 12000, holdExpiresAt: booking.holdExpiresAt }));
    const first = await createPaymentSession(database, booking.reservationId, { returnUrl: "/r/test-token" });
    expect(await createPaymentSession(database, booking.reservationId, { returnUrl: "/r/test-token" })).toEqual(first);
    const [record] = await database.select().from(payment);
    expect((await getGatewaySession(record.id, database)).returnUrl).toBe("/r/test-token");
    await expect(createPaymentSession(database, booking.reservationId, { returnUrl: "//evil.example/" })).rejects.toMatchObject({ code: "validation_failed" });
  });
  it("partial refund reports only successfully refunded money", async () => {
    const { record, booking } = await prepare(); await post(record.externalId!);
    await withCtx({ db: database, now: TEST_NOW }, ctx => requestRefund(ctx, { paymentId: record.id, reservationId: booking.reservationId, occurrenceIds: [booking.occurrenceId], amount: 4000, reason: "partial" }));
    expect(await paymentStatus(database, booking.reservationId)).toEqual({ status: "paid", refundedAmount: 0 });
    await runDueJobs(await now(database), { db: database });
    expect(await paymentStatus(database, booking.reservationId)).toEqual({ status: "partially_refunded", refundedAmount: 4000 });
  });
});
