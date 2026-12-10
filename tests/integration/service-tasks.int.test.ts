import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { bootstrap } from "@/src/composition";
import { withCtx, type Ctx } from "@/src/core/ctx";
import { newId } from "@/src/core/ids";
import { alert, device, eventLog, serviceTask, simDevice } from "@/src/db/schema";
import { simSetBattery } from "@/src/modules/access";
import { ackAlert, cancelServiceTask, completeServiceTask, listServiceTasks, resolveAlert, takeServiceTask } from "@/src/modules/dispatch";
import { ServiceTasksResponseSchema } from "@/src/contracts/api";
import { setupTestDb, truncateAll } from "./helpers/db";
import { accessFixture, TEST_NOW } from "./helpers/access-fixtures";

const database = setupTestDb();
const operatorId = newId();
const staff = <T>(fn: (ctx: Ctx) => Promise<T>, id = operatorId) => withCtx({ db: database, now: TEST_NOW, actor: { kind: "staff", id } }, fn);
beforeAll(bootstrap);
beforeEach(() => truncateAll(database));
async function lowBattery() {
  const fixture = await accessFixture(database);
  const deviceId = [...fixture.deviceIds.values()][0];
  await withCtx({ db: database, now: TEST_NOW }, ctx => simSetBattery(ctx, deviceId, 18));
  const [task] = await database.select().from(serviceTask);
  return { ...fixture, task, deviceId };
}

describe("service task lifecycle", () => {
  it.each(["open", "acknowledged", "resolved"] as const)("low battery → take → complete restores battery and handles a %s alert", async status => {
    const { task, deviceId, model } = await lowBattery();
    if (status === "acknowledged") await staff(ctx => ackAlert(ctx, task.alertId!, operatorId));
    if (status === "resolved") await staff(ctx => resolveAlert(ctx, task.alertId!, operatorId));
    const tasks = ServiceTasksResponseSchema.parse(await staff(ctx => listServiceTasks(ctx, { status: "open", facilitySlug: model.slug })));
    expect(tasks.tasks).toMatchObject([{ id: task.id, deviceName: expect.any(String), createdAt: TEST_NOW.toISOString(), assignedTo: null, alertType: "LOW_BATTERY" }]);
    expect((await staff(ctx => listServiceTasks(ctx, { status: "done" }))).tasks).toEqual([]);
    expect((await staff(ctx => listServiceTasks(ctx, { facilitySlug: "other" }))).tasks).toEqual([]);
    await staff(ctx => takeServiceTask(ctx, task.id));
    await staff(ctx => completeServiceTask(ctx, task.id, "  Wymieniono baterię i sprawdzono zamek.  "));
    expect(await database.select().from(serviceTask)).toMatchObject([{
      status: "done", assignedTo: operatorId, completionNote: "Wymieniono baterię i sprawdzono zamek.", cancellationReason: null,
    }]);
    expect((await database.select().from(device).where(eq(device.id, deviceId)))[0].batteryPct).toBe(100);
    expect((await database.select().from(simDevice).where(eq(simDevice.deviceId, deviceId)))[0].batteryPct).toBe(100);
    expect(await database.select().from(alert)).toMatchObject([{ status: "resolved", resolvedAt: TEST_NOW }]);
    const events = await database.select().from(eventLog);
    expect(events.filter(event => event.type === "device.battery_reported").map(event => event.payload.pct)).toEqual([18, 100]);
    for (const type of ["service_task.created", "service_task.taken", "service_task.completed", "alert.resolved"]) {
      expect(events.filter(event => event.type === type)).toHaveLength(1);
    }
    expect(events.find(event => event.type === "service_task.taken")).toMatchObject({
      actor: { kind: "staff", id: operatorId }, payload: { taskId: task.id, operatorId },
    });
    await expect(staff(ctx => completeServiceTask(ctx, task.id, "powtórka"))).rejects.toMatchObject({ code: "service_task_wrong_status" });
    expect(await database.select().from(eventLog)).toHaveLength(events.length);
  });
  it("rejects completing an open task, empty notes/reasons, non-staff actors and missing tasks", async () => {
    const { task } = await lowBattery();
    await expect(staff(ctx => completeServiceTask(ctx, task.id, "Wymieniono"))).rejects.toMatchObject({ code: "service_task_wrong_status" });
    await expect(staff(ctx => completeServiceTask(ctx, task.id, "  "))).rejects.toMatchObject({ code: "validation_failed" });
    await expect(staff(ctx => cancelServiceTask(ctx, task.id, "  "))).rejects.toMatchObject({ code: "validation_failed" });
    await expect(staff(ctx => completeServiceTask(ctx, task.id, "x".repeat(2001)))).rejects.toMatchObject({ code: "validation_failed" });
    await expect(withCtx({ db: database, now: TEST_NOW }, ctx => takeServiceTask(ctx, task.id))).rejects.toMatchObject({ code: "forbidden" });
    await expect(staff(ctx => takeServiceTask(ctx, newId()))).rejects.toMatchObject({ code: "not_found" });
    expect((await database.select().from(serviceTask))[0]).toMatchObject({ status: "open", assignedTo: null, completionNote: null, cancellationReason: null });
  });
  it("only one operator wins concurrent takes and emits the transition once", async () => {
    const { task } = await lowBattery();
    const other = newId();
    const results = await Promise.allSettled([operatorId, other].map(id => staff(ctx => takeServiceTask(ctx, task.id), id)));
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(results.find(result => result.status === "rejected")).toMatchObject({ reason: { code: "service_task_wrong_status" } });
    const [changed] = await database.select().from(serviceTask);
    expect(changed.status).toBe("in_progress");
    expect([operatorId, other]).toContain(changed.assignedTo);
    const taken = await database.select().from(eventLog).where(eq(eventLog.type, "service_task.taken"));
    expect(taken).toHaveLength(1);
    expect(taken[0].actor?.id).toBe(changed.assignedTo);
  });
  it.each([false, true])("cancels a task (taken: %s) with a reason without changing battery or resolving the alert", async taken => {
    const { task, deviceId } = await lowBattery();
    if (taken) await staff(ctx => takeServiceTask(ctx, task.id));
    await staff(ctx => cancelServiceTask(ctx, task.id, "  Zlecenie przekazano ekipie zewnętrznej.  "));
    expect((await database.select().from(serviceTask))[0]).toMatchObject({ status: "cancelled", cancellationReason: "Zlecenie przekazano ekipie zewnętrznej.", completionNote: null });
    expect((await database.select().from(device).where(eq(device.id, deviceId)))[0].batteryPct).toBe(18);
    expect((await database.select().from(alert))[0].status).toBe("open");
    expect(await database.select().from(eventLog).where(eq(eventLog.type, "service_task.cancelled"))).toHaveLength(1);
    for (const change of [takeServiceTask, (ctx: Ctx, id: string) => completeServiceTask(ctx, id, "Wykonano"), (ctx: Ctx, id: string) => cancelServiceTask(ctx, id, "Ponownie")]) {
      await expect(staff(ctx => change(ctx, task.id))).rejects.toMatchObject({ code: "service_task_wrong_status" });
    }
  });
});
