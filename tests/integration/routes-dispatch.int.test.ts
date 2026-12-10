import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { setupTestDb, truncateAll } from "./helpers/db";
import { accessFixture, TEST_NOW } from "./helpers/access-fixtures";
import { withCtx } from "@/src/core/ctx";
import { newId } from "@/src/core/ids";
import { runDueJobs } from "@/src/core/jobs";
import { encodeSession } from "@/src/server/session";
import { alert, eventLog } from "@/src/db/schema";
import { simSetBattery } from "@/src/modules/access";
import { DispatchFeedResponseSchema, DispatchOverviewSchema } from "@/src/contracts/api";
import { GET as overview } from "@/app/api/v1/dispatch/overview/route";
import { GET as feed } from "@/app/api/v1/dispatch/feed/route";
import { POST as unlock } from "@/app/api/v1/dispatch/devices/[id]/unlock/route";
import { POST as ack } from "@/app/api/v1/dispatch/alerts/[id]/ack/route";
import { POST as resolve } from "@/app/api/v1/dispatch/alerts/[id]/resolve/route";

const database = setupTestDb();
beforeEach(() => truncateAll(database));
const operatorId = newId();
function request(path: string, method = "GET", body?: unknown, role: "operator" | "school_admin" | null = "operator") {
  const headers: Record<string, string> = {};
  if (role) headers.cookie = `session=${encodeSession({ userId: operatorId, role, schoolId: null })}`;
  return new Request(`http://localhost:3000/api/v1/dispatch/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}
const params = (id: string) => ({ params: Promise.resolve({ id }) });
describe("dispatch HTTP routes", () => {
  it("requires operator role on every endpoint", async () => {
    await accessFixture(database);
    expect((await overview(request("overview", "GET", undefined, null))).status).toBe(401);
    expect((await overview(request("overview", "GET", undefined, "school_admin"))).status).toBe(403);
    expect((await feed(request("feed", "GET", undefined, "school_admin"))).status).toBe(403);
    for (const [handler, path, body] of [[unlock, "devices/x/unlock", { reason: "Pomoc" }], [ack, "alerts/x/ack", {}], [resolve, "alerts/x/resolve", {}]] as const) {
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
