import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { bootstrap } from "@/src/composition";
import { withCtx } from "@/src/core/ctx";
import { newId } from "@/src/core/ids";
import { school, staffUser } from "@/src/db/schema/core";
import { encodeSession } from "@/src/server/session";
import { device, eventLog, serviceTask } from "@/src/db/schema";
import { simSetBattery } from "@/src/modules/access";
import { ServiceTasksResponseSchema } from "@/src/contracts/api";
import { GET as list } from "@/app/api/v1/dispatch/service-tasks/route";
import { POST as take } from "@/app/api/v1/dispatch/service-tasks/[id]/take/route";
import { POST as complete } from "@/app/api/v1/dispatch/service-tasks/[id]/complete/route";
import { POST as cancel } from "@/app/api/v1/dispatch/service-tasks/[id]/cancel/route";
import { setupTestDb, truncateAll } from "./helpers/db";
import { accessFixture, TEST_NOW } from "./helpers/access-fixtures";

const database = setupTestDb();
const operatorId = newId(), schoolAdminId = newId();
beforeAll(bootstrap);
beforeEach(async () => {
  await truncateAll(database);
  await database.insert(school).values({ id: schoolAdminId, slug: schoolAdminId, name: "School", address: "Lublin" });
  await database.insert(staffUser).values([
    { id: operatorId, email: "operator@test.example", name: "Operator", role: "operator" },
    { id: schoolAdminId, email: "school@test.example", name: "School", role: "school_admin", schoolId: schoolAdminId },
  ]);
});
function request(path = "", method = "GET", body?: unknown, role: "operator" | "school_admin" | null = "operator", origin?: string) {
  const headers: Record<string, string> = {};
  if (role) headers.cookie = `session=${encodeSession({ userId: role === "operator" ? operatorId : schoolAdminId, sv: 1 })}`;
  if (origin) headers.origin = origin;
  return new Request(`http://localhost:3000/api/v1/dispatch/service-tasks${path}`, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const params = (id: string) => ({ params: Promise.resolve({ id }) });
async function prepare() {
  const fixture = await accessFixture(database);
  const deviceId = [...fixture.deviceIds.values()][0];
  await withCtx({ db: database, now: TEST_NOW }, ctx => simSetBattery(ctx, deviceId, 18));
  const [task] = await database.select().from(serviceTask);
  return { ...fixture, task, deviceId };
}
describe("service task HTTP routes", () => {
  it("requires operator role on the list and every mutation", async () => {
    for (const [role, status] of [[null, 401], ["school_admin", 403]] as const) {
      expect((await list(request("", "GET", undefined, role))).status).toBe(status);
      for (const [handler, path, body] of [[take, "take", {}], [complete, "complete", { note: "Wykonano" }], [cancel, "cancel", { reason: "Duplikat" }]] as const) {
        expect((await handler(request(`/x/${path}`, "POST", body, role), params(newId()))).status).toBe(status);
      }
    }
  });
  it("lists with status/facility filters, validates query and mutation bodies, and audits the session actor", async () => {
    const { task, deviceId, model } = await prepare();
    const listing = await list(request(`?status=open&facilitySlug=${model.slug}`));
    expect(listing.status).toBe(200);
    expect(listing.headers.get("cache-control")).toBe("no-store");
    expect(ServiceTasksResponseSchema.parse(await listing.json()).tasks).toMatchObject([{ id: task.id, status: "open" }]);
    for (const query of ["?status=unknown", "?actor=forged"]) expect((await list(request(query))).status).toBe(400);
    const filtered = await list(request("?status=done"));
    expect(ServiceTasksResponseSchema.parse(await filtered.json()).tasks).toEqual([]);
    expect((await complete(request(`/${task.id}/complete`, "POST", { note: "Wykonano" }), params(task.id))).status).toBe(409);
    expect((await take(request("/bad/take", "POST", {}), params("bad"))).status).toBe(400);
    expect((await take(request(`/${task.id}/take`, "POST", { assignedTo: newId() }), params(task.id))).status).toBe(400);
    expect((await take(request(`/${task.id}/take`, "POST", {}, "operator", "https://outside.example"), params(task.id))).status).toBe(403);
    expect((await take(request(`/${task.id}/take`, "POST", {}), params(task.id))).status).toBe(204);
    const stale = await take(request(`/${task.id}/take`, "POST", {}), params(task.id));
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ error: "service_task_wrong_status", message: expect.stringContaining("zadania serwisowego") });
    for (const body of [{}, { note: "   " }, { note: "x".repeat(2001) }, { note: "Wykonano", operatorId: newId() }]) {
      expect((await complete(request(`/${task.id}/complete`, "POST", body), params(task.id))).status).toBe(400);
    }
    const response = await complete(request(`/${task.id}/complete`, "POST", { note: "Wymieniono baterię" }), params(task.id));
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect((await database.select().from(serviceTask))[0]).toMatchObject({ assignedTo: operatorId, completionNote: "Wymieniono baterię", status: "done" });
    expect((await database.select().from(device).where(eq(device.id, deviceId)))[0].batteryPct).toBe(100);
    expect((await database.select().from(eventLog).where(eq(eventLog.type, "service_task.completed")))[0].actor).toEqual({ kind: "staff", id: operatorId });
  });
  it("cancels with a required reason and rejects a missing task", async () => {
    const { task } = await prepare();
    for (const body of [{}, { reason: " " }, { reason: "x".repeat(2001) }]) {
      expect((await cancel(request(`/${task.id}/cancel`, "POST", body), params(task.id))).status).toBe(400);
    }
    expect((await cancel(request(`/${task.id}/cancel`, "POST", { reason: "Duplikat zlecenia" }), params(task.id))).status).toBe(204);
    expect((await cancel(request(`/${task.id}/cancel`, "POST", { reason: "Ponownie" }), params(task.id))).status).toBe(409);
    expect((await take(request("/missing/take", "POST", {}), params(newId()))).status).toBe(404);
    expect((await database.select().from(serviceTask))[0]).toMatchObject({ status: "cancelled", cancellationReason: "Duplikat zlecenia" });
  });
});
