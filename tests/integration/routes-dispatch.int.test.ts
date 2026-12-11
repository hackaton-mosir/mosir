import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { setupTestDb, truncateAll } from "./helpers/db";
import { accessFixture, TEST_NOW } from "./helpers/access-fixtures";
import { withCtx } from "@/src/core/ctx";
import { newId } from "@/src/core/ids";
import { runDueJobs } from "@/src/core/jobs";
import { school, staffUser } from "@/src/db/schema/core";
import { encodeSession } from "@/src/server/session";
import { accessGrant, accessPoint, alert, eventLog } from "@/src/db/schema";
import { simSetBattery } from "@/src/modules/access";
import { DispatchFeedResponseSchema, DispatchOverviewSchema, ServiceCodeResponseSchema } from "@/src/contracts/api";
import { GET as overview } from "@/app/api/v1/dispatch/overview/route";
import { GET as feed } from "@/app/api/v1/dispatch/feed/route";
import { POST as passage } from "@/app/api/v1/dispatch/devices/[id]/passage/route";
import { POST as unlock } from "@/app/api/v1/dispatch/devices/[id]/unlock/route";
import { POST as ack } from "@/app/api/v1/dispatch/alerts/[id]/ack/route";
import { POST as resolve } from "@/app/api/v1/dispatch/alerts/[id]/resolve/route";
import { POST as serviceCode } from "@/app/api/v1/dispatch/facilities/[slug]/service-codes/route";

const database = setupTestDb();
beforeEach(async () => {
  await truncateAll(database);
  await database.insert(school).values({ id: schoolAdminId, slug: schoolAdminId, name: "School", address: "Lublin" });
  await database.insert(staffUser).values([
    { id: operatorId, email: "operator@test.example", name: "Operator", role: "operator" },
    { id: schoolAdminId, email: "school@test.example", name: "School", role: "school_admin", schoolId: schoolAdminId },
  ]);
});
const operatorId = newId(), schoolAdminId = newId();
function request(path: string, method = "GET", body?: unknown, role: "operator" | "school_admin" | null = "operator") {
  const headers: Record<string, string> = {};
  if (role) headers.cookie = `session=${encodeSession({ userId: role === "operator" ? operatorId : schoolAdminId, sv: 1 })}`;
  return new Request(`http://localhost:3000/api/v1/dispatch/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}
const params = (id: string) => ({ params: Promise.resolve({ id }) });
describe("dispatch HTTP routes", () => {
  it("requires operator role on every endpoint", async () => {
    await accessFixture(database);
    expect((await overview(request("overview", "GET", undefined, null))).status).toBe(401);
    expect((await overview(request("overview", "GET", undefined, "school_admin"))).status).toBe(403);
    expect((await feed(request("feed", "GET", undefined, "school_admin"))).status).toBe(403);
    for (const [handler, path, body] of [[passage, "devices/x/passage", { reason: "Turniej", until: null }], [unlock, "devices/x/unlock", { reason: "Pomoc" }], [ack, "alerts/x/ack", {}], [resolve, "alerts/x/resolve", {}]] as const) {
      expect((await handler(request(path, "POST", body, null), params(newId()))).status).toBe(401);
      expect((await handler(request(path, "POST", body, "school_admin"), params(newId()))).status).toBe(403);
    }
  });
  it("overview and feed match the frontend contracts, including strict query validation", async () => {
    const fixture = await accessFixture(database);
    const res = await overview(request("overview"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(DispatchOverviewSchema.parse(await res.json()).facilities[0].slug).toBe(fixture.model.slug);
    await withCtx({ db: database, now: TEST_NOW }, ctx => ctx.emit("device.online", { deviceId: newId() }, { facilityId: fixture.facilityId }));
    const events = await feed(request("feed?since=2000-01-01T00:00:00.000Z"));
    expect(events.status).toBe(200);
    expect(DispatchFeedResponseSchema.parse(await events.json()).events).toHaveLength(1);
    expect((await feed(request("feed?since=bad"))).status).toBe(400);
    expect((await feed(request("feed?unknown=1"))).status).toBe(400);
  });
  it("unlock validates the reason and UUID, queues the effect, and returns 204", async () => {
    const fixture = await accessFixture(database), id = [...fixture.deviceIds.values()][0];
    expect((await unlock(request(`devices/${id}/unlock`, "POST", { reason: "  " }), params(id))).status).toBe(400);
    expect((await unlock(request("devices/bad/unlock", "POST", { reason: "Pomoc" }), params("bad"))).status).toBe(400);
    const response = await unlock(request(`devices/${id}/unlock`, "POST", { reason: "Pomoc przy wejściu" }), params(id));
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    await runDueJobs(new Date(+TEST_NOW + 1000), { db: database });
    expect((await database.select().from(eventLog).where(eq(eventLog.type, "lock.opened")))[0].payload).toMatchObject({ operatorId, reason: "Pomoc przy wejściu" });
  });
  it("only an operator can issue service codes; a point and a reason are required", async () => {
    const fixture = await accessFixture(database);
    const [point] = await database.select().from(accessPoint).where(eq(accessPoint.facilityId, fixture.facilityId));
    const path = `facilities/${fixture.model.slug}/service-codes`;
    const context = { params: Promise.resolve({ slug: fixture.model.slug }) };
    const body = { accessPointId: point.id, reason: "Wymiana baterii" };
    expect((await serviceCode(request(path, "POST", body, null), context)).status).toBe(401);
    expect((await serviceCode(request(path, "POST", body, "school_admin"), context)).status).toBe(403);
    for (const invalid of [{ accessPointId: point.id }, { ...body, reason: "  " }, { ...body, reason: "x".repeat(1001) }, { ...body, accessPointId: "bad" }, { ...body, actor: "forged" }]) {
      expect((await serviceCode(request(path, "POST", invalid), context)).status).toBe(400);
    }
    expect((await serviceCode(request(path, "POST", { ...body, accessPointId: newId() }), context)).status).toBe(404);
    expect(await database.select().from(accessGrant)).toHaveLength(0);
    const response = await serviceCode(request(path, "POST", body), context);
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const result = ServiceCodeResponseSchema.parse(await response.json());
    expect(result.accessPointId).toBe(point.id);
    expect(+new Date(result.expiresAt) - +new Date(result.serverNow)).toBe(30 * 60_000);
    const [event] = await database.select().from(eventLog).where(eq(eventLog.type, "access.service_code_issued"));
    expect(event.actor).toEqual({ kind: "staff", id: operatorId });
    expect(JSON.stringify(event)).not.toContain(JSON.stringify(result.pin));
    const dispatch = DispatchOverviewSchema.parse(await (await overview(request("overview"))).json());
    expect(dispatch.facilities[0].accessPoints).toContainEqual({ id: point.id, deviceName: expect.any(String), online: true });
    expect(JSON.stringify(dispatch)).not.toContain(JSON.stringify(result.pin));
    const events = await (await feed(request("feed?since=2000-01-01T00:00:00.000Z"))).json();
    expect(JSON.stringify(events)).not.toContain(JSON.stringify(result.pin));
  });
  it("ack and resolve audit the operator, are idempotent and return 404 for missing alerts", async () => {
    const fixture = await accessFixture(database), deviceId = [...fixture.deviceIds.values()][0];
    // Bootstrap via a request so simulator reports invoke the actual dispatch handlers.
    await overview(request("overview"));
    await withCtx({ db: database, now: TEST_NOW }, ctx => simSetBattery(ctx, deviceId, 18));
    const [opened] = await database.select().from(alert);
    for (const handler of [ack, ack, resolve, resolve]) {
      const response = await handler(request(`alerts/${opened.id}`, "POST", {}), params(opened.id));
      expect(response.status).toBe(204);
      expect(await response.text()).toBe("");
    }
    expect((await database.select().from(alert))[0].status).toBe("resolved");
    const events = await database.select().from(eventLog).where(eq(eventLog.type, "alert.acknowledged"));
    expect(events).toHaveLength(1);
    expect(events[0].actor).toEqual({ kind: "staff", id: operatorId });
    expect((await ack(request("alerts/missing/ack", "POST", {}), params(newId()))).status).toBe(404);
    expect((await resolve(request("alerts/missing/resolve", "POST", {}), params(newId()))).status).toBe(404);
  });
});

it("passage HTTP validates bounds, audits the operator and supports early disable", async () => {
  const fixture = await accessFixture(database), id = [...fixture.deviceIds.values()][0];
  const view = DispatchOverviewSchema.parse(await (await overview(request("overview"))).json());
  const until = new Date(+new Date(view.serverNow) + 7_200_000).toISOString();
  const path = `devices/${id}/passage`;
  for (const body of [{ until, reason: " " }, { until: "bad", reason: "Turniej" }, { until, reason: "Turniej", operatorId: "forged" }, { until: new Date(+new Date(view.serverNow) + 46_800_000).toISOString(), reason: "Turniej" }]) {
    expect((await passage(request(path, "POST", body), params(id))).status).toBe(400);
  }
  expect((await passage(request(path, "POST", { until, reason: "Turniej" }), params(id))).status).toBe(204);
  const [event] = await database.select().from(eventLog).where(eq(eventLog.type, "lock.passage_changed"));
  expect(event.actor).toEqual({ kind: "staff", id: operatorId });
  expect((await passage(request(path, "POST", { until: null, reason: "Koniec" }), params(id))).status).toBe(204);
});
