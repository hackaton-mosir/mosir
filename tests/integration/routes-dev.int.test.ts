import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { setupTestDb, truncateAll } from "./helpers/db";
import { accessFixture, fixtureReservation, TEST_NOW } from "./helpers/access-fixtures";
import { getEnv } from "@/src/core/env";
import { newId } from "@/src/core/ids";
import { createPaymentSession, confirmationStep } from "@/src/modules/payments";
import { withCtx } from "@/src/core/ctx";
import { eventLog, mockGatewaySession, payment, simDevice } from "@/src/db/schema";
import { KeypadResponseSchema, SimDevicesResponseSchema } from "@/src/contracts/api";
import { GatewaySessionResponseSchema } from "@/components/dev/api";
import { GET as devices } from "@/app/api/v1/dev/sim/devices/route";
import { POST as keypad } from "@/app/api/v1/dev/sim/devices/[id]/keypad/route";
import { POST as connectivity } from "@/app/api/v1/dev/sim/devices/[id]/connectivity/route";
import { POST as battery } from "@/app/api/v1/dev/sim/devices/[id]/battery/route";
import { POST as intercom } from "@/app/api/v1/dev/sim/devices/[id]/intercom/route";
import { GET as gateway } from "@/app/api/v1/dev/gateway/[sessionId]/route";
import { POST as pay } from "@/app/api/v1/dev/gateway/[sessionId]/pay/route";
import { POST as fail } from "@/app/api/v1/dev/gateway/[sessionId]/fail/route";
import { POST as resend } from "@/app/api/v1/dev/gateway/[sessionId]/resend-webhook/route";
import { POST as webhook } from "@/app/api/v1/payments/[provider]/webhook/route";

const database = setupTestDb();
beforeEach(() => truncateAll(database));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
const request = (path: string, body?: unknown) => new Request(`http://localhost:3000/api/v1/dev/${path}`, { method: body === undefined ? "GET" : "POST", body: body === undefined ? undefined : JSON.stringify(body) });
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const sessionParams = (sessionId: string) => ({ params: Promise.resolve({ sessionId }) });
async function session() {
  const fixture = await accessFixture(database);
  const booking = await fixtureReservation(database, fixture);
  await withCtx({ db: database, now: TEST_NOW }, ctx => confirmationStep.start(ctx, { reservationId: booking.reservationId, amount: 12000, holdExpiresAt: booking.holdExpiresAt }));
  await createPaymentSession(database, booking.reservationId, { returnUrl: "/r/test" });
  const [record] = await database.select().from(payment);
  return record.id;
}
function installWebhookHttp() {
  const sender = vi.fn(async (url: string, init: RequestInit) => webhook(new Request(url, init), { params: Promise.resolve({ provider: "mock" }) }));
  vi.stubGlobal("fetch", sender);
  return sender;
}
describe("simulator HTTP routes", () => {
  it("lists hardware by facility and never serializes PINs", async () => {
    const fixture = await accessFixture(database);
    const response = await devices(request(`sim/devices?facility=${fixture.model.slug}`));
    expect(response.status).toBe(200);
    const data = SimDevicesResponseSchema.parse(await response.json());
    expect(data.devices).toHaveLength(fixture.deviceIds.size);
    expect(JSON.stringify(data)).not.toContain('"pin":');
    expect(SimDevicesResponseSchema.parse(await (await devices(request("sim/devices?facility=missing"))).json()).devices).toHaveLength(0);
    expect((await devices(request("sim/devices?extra=1"))).status).toBe(400);
  });
  it("keypad accepts malformed attempts for counting and validates the input shape", async () => {
    const fixture = await accessFixture(database), id = [...fixture.deviceIds.values()][0];
    const response = await keypad(request(`sim/devices/${id}/keypad`, { pin: "not-a-pin" }), params(id));
    expect(response.status).toBe(200);
    expect(KeypadResponseSchema.parse(await response.json())).toMatchObject({ result: "rejected", reason: "unknown_code" });
    expect((await keypad(request("sim/devices/keypad", { pin: "" }), params(id))).status).toBe(400);
    expect((await keypad(request("sim/devices/keypad", { pin: "123456", extra: true }), params(id))).status).toBe(400);
    expect((await keypad(request("sim/devices/keypad", { pin: "123456" }), params(newId()))).status).toBe(404);
  });
  it("connectivity, battery and intercom return empty 204 and persist the events", async () => {
    const fixture = await accessFixture(database), id = [...fixture.deviceIds.values()][0];
    for (const [handler, action, body] of [[connectivity, "connectivity", { online: false }], [battery, "battery", { pct: 18 }], [intercom, "intercom", {}]] as const) {
      const response = await handler(request(`sim/devices/${id}/${action}`, body), params(id));
      expect(response.status).toBe(204);
      expect(await response.text()).toBe("");
    }
    expect((await database.select().from(simDevice).where(eq(simDevice.deviceId, id)))[0]).toMatchObject({ online: false, batteryPct: 18 });
    expect(await database.select().from(eventLog).where(eq(eventLog.type, "intercom.called"))).toHaveLength(1);
    expect((await battery(request("sim/battery", { pct: 101 }), params(id))).status).toBe(400);
    expect((await connectivity(request("sim/connectivity", { online: "yes" }), params(id))).status).toBe(400);
  });
  it("all dev routes are hidden when DEV_MODULES is off", async () => {
    await accessFixture(database);
    for (const [key, value] of Object.entries(getEnv())) vi.stubEnv(key, value);
    vi.stubEnv("DEV_MODULES", "0");
    const next = { params: Promise.resolve({ id: newId(), sessionId: newId() }) };
    for (const handler of [devices, gateway, keypad, connectivity, battery, intercom, pay, fail, resend]) {
      expect((await handler(request("hidden", {}), next)).status).toBe(404);
    }
  });
});
describe("gateway HTTP routes", () => {
  it("read maps gateway lifecycle states to the frontend contract and reports business-time expiry", async () => {
    const id = await session();
    const response = await gateway(request(`gateway/${id}`), sessionParams(id));
    expect(response.status).toBe(200);
    expect(GatewaySessionResponseSchema.parse(await response.json()).session).toMatchObject({ id, status: "pending", amount: 12000, returnUrl: "/r/test" });
    for (const [stored, expected] of [["cancelled", "expired"], ["refunded", "paid"]] as const) {
      await database.update(mockGatewaySession).set({ status: stored }).where(eq(mockGatewaySession.id, id));
      expect(GatewaySessionResponseSchema.parse(await (await gateway(request(`gateway/${id}`), sessionParams(id))).json()).session.status).toBe(expected);
    }
    await database.update(mockGatewaySession).set({ status: "pending", expiresAt: TEST_NOW }).where(eq(mockGatewaySession.id, id));
    expect(GatewaySessionResponseSchema.parse(await (await gateway(request(`gateway/${id}`), sessionParams(id))).json()).session.status).toBe("expired");
    expect((await gateway(request("gateway/missing"), sessionParams(newId()))).status).toBe(404);
  });
  it("pay sends a real signed Request through the webhook handler; resend is idempotent", async () => {
    const id = await session(), sender = installWebhookHttp();
    for (const handler of [pay, resend]) {
      const response = await handler(request(`gateway/${id}/pay`, {}), sessionParams(id));
      expect(response.status).toBe(204);
      expect(await response.text()).toBe("");
    }
    expect(sender).toHaveBeenCalledTimes(2);
    expect((await database.select().from(payment))[0].status).toBe("paid");
    expect(await database.select().from(eventLog).where(eq(eventLog.type, "payment.succeeded"))).toHaveLength(1);
  });
  it("fail dispatches a signed failure; expired sessions cannot pay or send a pending webhook", async () => {
    const id = await session(); installWebhookHttp();
    expect((await fail(request(`gateway/${id}/fail`, {}), sessionParams(id))).status).toBe(204);
    expect((await database.select().from(payment))[0].status).toBe("failed");
    await database.update(mockGatewaySession).set({ status: "pending", expiresAt: TEST_NOW }).where(eq(mockGatewaySession.id, id));
    expect((await pay(request(`gateway/${id}/pay`, {}), sessionParams(id))).status).toBe(410);
    expect((await resend(request(`gateway/${id}/resend-webhook`, {}), sessionParams(id))).status).toBe(409);
  });
});
