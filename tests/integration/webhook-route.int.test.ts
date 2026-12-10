import { beforeEach, describe, expect, it } from "vitest";
import { setupTestDb, truncateAll } from "./helpers/db";
import { accessFixture, fixtureReservation, TEST_NOW } from "./helpers/access-fixtures";
import { withCtx } from "@/src/core/ctx";
import { getEnv } from "@/src/core/env";
import { wallNowMs } from "@/src/core/clock";
import { newId } from "@/src/core/ids";
import { confirmationStep, createPaymentSession } from "@/src/modules/payments";
import { signWebhook } from "@/src/modules/payments/domain";
import { eventLog, payment } from "@/src/db/schema";
import { POST } from "@/app/api/v1/payments/[provider]/webhook/route";

const database = setupTestDb();
beforeEach(() => truncateAll(database));
const params = (provider = "mock") => ({ params: Promise.resolve({ provider }) });
async function prepare() {
  const fixture = await accessFixture(database);
  const booking = await fixtureReservation(database, fixture);
  await withCtx({ db: database, now: TEST_NOW }, ctx => confirmationStep.start(ctx, { reservationId: booking.reservationId, amount: 12000, holdExpiresAt: booking.holdExpiresAt }));
  await createPaymentSession(database, booking.reservationId);
  const [record] = await database.select().from(payment);
  return JSON.stringify({ eventId: newId(), externalId: record.externalId, status: "paid", amount: 12000, currency: "PLN" });
}
function signed(raw: string, signatureFor = raw) {
  return new Request("http://localhost:3000/api/v1/payments/mock/webhook", { method: "POST", body: raw,
    headers: { "Content-Type": "application/json", "X-Mock-Signature": signWebhook(getEnv().MOCK_GATEWAY_SECRET, signatureFor, Math.floor(wallNowMs() / 1000)) },
  });
}
describe("raw payment webhook route", () => {
  it("invalid or missing signature returns 400 with no database mutations", async () => {
    const raw = await prepare(), before = await database.select().from(eventLog);
    expect((await POST(signed(`${raw} `, raw), params())).status).toBe(400);
    expect((await POST(new Request("http://localhost:3000/api/v1/payments/mock/webhook", { method: "POST", body: raw }), params())).status).toBe(400);
    expect((await database.select().from(payment))[0].status).toBe("pending");
    expect(await database.select().from(eventLog)).toHaveLength(before.length);
  });
  it("verifies the exact raw bytes before parsing, accepts replay and emits payment.succeeded once", async () => {
    const raw = ` \n${await prepare()}\n `;
    for (let n = 0; n < 2; n++) {
      const response = await POST(signed(raw), params());
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ ok: true, serverNow: expect.any(String) });
    }
    expect((await database.select().from(payment))[0].status).toBe("paid");
    expect((await database.select().from(eventLog)).filter(row => row.type === "payment.succeeded")).toHaveLength(1);
  });
  it("rejects unsupported providers, malformed signed JSON and mismatched amounts", async () => {
    const raw = await prepare();
    expect((await POST(signed(raw), params("payu"))).status).toBe(404);
    expect((await POST(signed("not-json"), params())).status).toBe(400);
    const wrongAmount = JSON.stringify({ ...JSON.parse(raw), amount: 1 });
    expect((await POST(signed(wrongAmount), params())).status).toBe(422);
    expect((await database.select().from(payment))[0].status).toBe("pending");
  });
});
