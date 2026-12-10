import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { setupTestDb, truncateAll } from "./helpers/db";
import { accessFixture, TEST_NOW } from "./helpers/access-fixtures";
import { bootstrap } from "@/src/composition";
import { withCtx } from "@/src/core/ctx";
import { newId } from "@/src/core/ids";
import { runDueJobs } from "@/src/core/jobs";
import { alert, device, eventLog, job, serviceTask, simDevice, planVersion, facility } from "@/src/db/schema";
import { remoteUnlock, simIntercom, simKeypad, simSetBattery, simSetConnectivity } from "@/src/modules/access";
import { ackAlert, checkOffline, evaluateFacilityLights, feed, onScheduleChanged, overview, resolveAlert,
  setCurrentAndNextProvider, setReservationFacilityProvider, setScheduleProvider } from "@/src/modules/dispatch";

const database = setupTestDb();
beforeAll(bootstrap);
beforeEach(async () => {
  await truncateAll(database);
  setScheduleProvider(async () => []);
  setReservationFacilityProvider(async () => null);
  setCurrentAndNextProvider(async () => ({}));
});
async function prepare() {
  const fixture = await accessFixture(database);
  // The Husarska access fixture has locks only; add the switch declared by the S8 plan.
  const lightId = newId();
  fixture.model.access.devices.push({ name: "lights", driver: "sim", kind: "switch" });
  const lightPlanId = newId();
  await database.insert(planVersion).values({ id: lightPlanId, facilityId: fixture.facilityId, number: 2, yaml: "light fixture", compiled: fixture.model });
  await database.update(facility).set({ currentPlanVersionId: lightPlanId }).where(eq(facility.id, fixture.facilityId));
  await database.insert(device).values({ id: lightId, facilityId: fixture.facilityId, name: "lights", driver: "sim", config: { kind: "switch" } });
  await database.insert(simDevice).values({ deviceId: lightId });
  fixture.deviceIds.set("lights", lightId);
  const lock = fixture.model.access.devices.find(item => item.kind === "lock")!;
  return { ...fixture, deviceId: fixture.deviceIds.get(lock.name)! };
}
const at = <T>(time: Date, fn: Parameters<typeof withCtx<T>>[1]) => withCtx({ db: database, now: time }, fn);
describe("dispatch rules", () => {
  it("I-D1 counts only the last ten minutes and deduplicates the sixth rejection", async () => {
    const { deviceId } = await prepare();
    for (let n = 0; n < 4; n++) await at(new Date(+TEST_NOW - 660_000), ctx => simKeypad(ctx, deviceId, "old-invalid"));
    for (let n = 0; n < 4; n++) await at(TEST_NOW, ctx => simKeypad(ctx, deviceId, "invalid"));
    expect(await database.select().from(alert)).toHaveLength(0);
    await at(TEST_NOW, ctx => simKeypad(ctx, deviceId, "invalid"));
    expect(await at(TEST_NOW, ctx => simKeypad(ctx, deviceId, "invalid"))).toEqual({ result: "rejected", reason: "keypad_locked" });
    expect(await database.select().from(alert)).toMatchObject([{ type: "BRUTE_FORCE", severity: "error" }]);
    expect(await database.select().from(eventLog).where(eq(eventLog.type, "alert.opened"))).toHaveLength(1);
  });
  it("I-D2 threshold is strictly below 20; concurrent repeated reports create one service task", async () => {
    const { deviceId, model } = await prepare();
    await at(TEST_NOW, ctx => simSetBattery(ctx, deviceId, 20));
    expect(await database.select().from(alert)).toHaveLength(0);
    await Promise.all([18, 17].map(pct => at(TEST_NOW, ctx => simSetBattery(ctx, deviceId, pct))));
    const alerts = await database.select().from(alert);
    expect(alerts).toMatchObject([{ type: "LOW_BATTERY" }]);
    const tasks = await database.select().from(serviceTask);
    const hardware = model.access.devices.find(item => item.name === [...model.access.devices].find(item => item.kind === "lock")!.name)!;
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ alertId: alerts[0].id, bring: hardware.bring ? [hardware.bring] : [] });
    expect(tasks[0].description).toContain(model.address);
  });
  it("I-D3 heartbeat timeout opens OFFLINE once; a heartbeat restores domain connectivity even when the simulator was online", async () => {
    const { deviceId } = await prepare();
    await database.update(device).set({ online: true, lastSeenAt: new Date(+TEST_NOW - 300_000) }).where(eq(device.id, deviceId));
    await at(TEST_NOW, checkOffline);
    expect(await database.select().from(alert)).toHaveLength(0);
    await database.update(device).set({ lastSeenAt: new Date(+TEST_NOW - 300_001) }).where(eq(device.id, deviceId));
    await at(TEST_NOW, checkOffline);
    await at(TEST_NOW, checkOffline);
    expect(await database.select().from(alert)).toMatchObject([{ type: "OFFLINE", status: "open" }]);
    expect((await database.select().from(device).where(eq(device.id, deviceId)))[0].online).toBe(false);
    expect((await database.select().from(simDevice).where(eq(simDevice.deviceId, deviceId)))[0].online).toBe(true);
    await at(TEST_NOW, ctx => simSetConnectivity(ctx, deviceId, true));
    expect((await database.select().from(device).where(eq(device.id, deviceId)))[0]).toMatchObject({ online: true, lastSeenAt: TEST_NOW });
    expect((await database.select().from(alert))[0]).toMatchObject({ status: "resolved", resolvedAt: TEST_NOW });
    expect(await database.select().from(eventLog).where(eq(eventLog.type, "alert.resolved"))).toHaveLength(1);
    expect(await database.select().from(job).where(and(eq(job.type, "dispatch.check_offline"), eq(job.status, "pending")))).toHaveLength(1);
  });
  it("online heartbeat refreshes last_seen without duplicate online events; explicit disconnection opens and reconnect closes the alert", async () => {
    const { deviceId } = await prepare();
    await at(TEST_NOW, ctx => simSetConnectivity(ctx, deviceId, true));
    expect((await database.select().from(device).where(eq(device.id, deviceId)))[0].lastSeenAt).toEqual(TEST_NOW);
    expect(await database.select().from(eventLog).where(eq(eventLog.type, "device.online"))).toHaveLength(0);
    await at(TEST_NOW, ctx => simSetConnectivity(ctx, deviceId, false));
    expect((await database.select().from(alert))[0].status).toBe("open");
    await at(TEST_NOW, ctx => simSetConnectivity(ctx, deviceId, true));
    expect((await database.select().from(alert))[0].status).toBe("resolved");
  });
  it("I-D4 adjacent 19–20 and 20–21 bookings keep lights on at 20:05 and turn them off at 21:05", async () => {
    const { facilityId, deviceIds } = await prepare();
    const make = (hour: number) => new Date(`2026-12-15T${hour}:00:00Z`);
    setScheduleProvider(async () => [{ start: make(19), end: make(20) }, { start: make(20), end: make(21) }]);
    const lightId = deviceIds.get("lights")!;
    await at(new Date("2026-12-15T18:49:00Z"), ctx => onScheduleChanged(ctx, { facilityId }));
    await runDueJobs(new Date("2026-12-15T18:50:00Z"), { db: database, advanceClock: true });
    expect((await database.select().from(simDevice).where(eq(simDevice.deviceId, lightId)))[0].switchOn).toBe(true);
    await runDueJobs(new Date("2026-12-15T20:05:00Z"), { db: database, advanceClock: true });
    expect((await database.select().from(simDevice).where(eq(simDevice.deviceId, lightId)))[0].switchOn).toBe(true);
    expect(await database.select().from(eventLog).where(eq(eventLog.type, "light.switched"))).toHaveLength(1);
    await runDueJobs(new Date("2026-12-15T21:05:00Z"), { db: database, advanceClock: true });
    expect((await database.select().from(simDevice).where(eq(simDevice.deviceId, lightId)))[0].switchOn).toBe(false);
    expect((await database.select().from(eventLog).where(eq(eventLog.type, "light.switched"))).map(row => row.payload.on)).toEqual([true, false]);
  });
  it("cancelling the last booking schedules recomputation and turns off a previously lit facility", async () => {
    const { facilityId, deviceIds } = await prepare();
    setScheduleProvider(async () => [{ start: TEST_NOW, end: new Date(+TEST_NOW + 60_000) }]);
    await at(TEST_NOW, ctx => evaluateFacilityLights(ctx, { facilityId }));
    setScheduleProvider(async () => []);
    const reservationId = newId();
    setReservationFacilityProvider(async (_db, id) => id === reservationId ? facilityId : null);
    await at(TEST_NOW, ctx => ctx.emit("reservation.conflicted", { reservationId, occurrenceIds: [] }));
    expect(await database.select().from(job).where(and(eq(job.type, "dispatch.evaluate_lights"), eq(job.status, "pending")))).toHaveLength(1);
    await runDueJobs(TEST_NOW, { db: database });
    expect((await database.select().from(simDevice).where(eq(simDevice.deviceId, deviceIds.get("lights")!)))[0].switchOn).toBe(false);
  });
  it("I-D5 rejects empty remote unlock reasons; the job emits the authenticated operator and reason", async () => {
    const { deviceId } = await prepare(), operatorId = newId();
    await expect(at(TEST_NOW, ctx => remoteUnlock(ctx, deviceId, "  ", operatorId))).rejects.toMatchObject({ code: "validation_failed" });
    await at(TEST_NOW, ctx => remoteUnlock(ctx, deviceId, "Pomoc przy domofonie", operatorId));
    expect(await database.select().from(eventLog).where(eq(eventLog.type, "lock.opened"))).toHaveLength(0);
    await runDueJobs(TEST_NOW, { db: database });
    expect((await database.select().from(eventLog).where(eq(eventLog.type, "lock.opened")))[0].payload).toMatchObject({ by: "remote", operatorId, reason: "Pomoc przy domofonie" });
  });
  it("ack and resolve are CAS/idempotent; overview omits resolved alerts and handled intercom calls", async () => {
    const { deviceId, model } = await prepare(), operatorId = newId();
    await at(TEST_NOW, ctx => simSetBattery(ctx, deviceId, 18));
    const [opened] = await database.select().from(alert);
    const staff = <T>(fn: Parameters<typeof withCtx<T>>[1]) => withCtx({ db: database, now: TEST_NOW, actor: { kind: "staff", id: operatorId } }, fn);
    await expect(at(TEST_NOW, ctx => ackAlert(ctx, opened.id, operatorId))).rejects.toMatchObject({ code: "forbidden" });
    await staff(ctx => ackAlert(ctx, opened.id, operatorId));
    await staff(ctx => ackAlert(ctx, opened.id, operatorId));
    await at(TEST_NOW, ctx => simIntercom(ctx, deviceId));
    setCurrentAndNextProvider(async () => ({ current: { shortCode: "ABC123", start: TEST_NOW.toISOString(), end: new Date(+TEST_NOW + 60_000).toISOString() } }));
    const view = await at(TEST_NOW, overview);
    expect(view.alerts[0].status).toBe("acknowledged");
    expect(view.facilities[0]).toMatchObject({ name: model.name, current: { shortCode: "ABC123" } });
    expect(view.intercomCalls).toHaveLength(1);
    await at(TEST_NOW, ctx => ctx.emit("lock.opened", { deviceId, by: "remote", operatorId, reason: "Pomoc" }, { facilityId: opened.facilityId }));
    await staff(ctx => resolveAlert(ctx, opened.id, operatorId));
    await staff(ctx => resolveAlert(ctx, opened.id, operatorId));
    expect((await at(TEST_NOW, overview)).alerts).toHaveLength(0);
    expect((await at(TEST_NOW, overview)).intercomCalls).toHaveLength(0);
    expect(await database.select().from(eventLog).where(eq(eventLog.type, "alert.acknowledged"))).toHaveLength(1);
    expect((await database.select().from(eventLog).where(eq(eventLog.type, "alert.acknowledged")))[0].actor).toEqual({ kind: "staff", id: operatorId });
  });
  it("feed uses business time after a clock jump, facility filtering, a 200-event cap, and fixed safe descriptions", async () => {
    const { facilityId } = await prepare();
    const recordedAt = new Date("2026-12-10T12:00:00Z");
    const occurredAt = new Date("2026-12-15T21:04:00Z"), since = new Date(+occurredAt - 30_000);
    await database.insert(eventLog).values(Array.from({ length: 205 }, () => ({ type: "credentials.rejected", payload: { reason: "secret@example.com PIN 123456" }, facilityId, occurredAt, recordedAt, correlationId: newId() })));
    const response = await at(TEST_NOW, ctx => feed(ctx, { since, facilityId }));
    expect(response.events).toHaveLength(200);
    expect(response.events[0].at).toBe(occurredAt.toISOString());
    expect(JSON.stringify(response)).not.toContain("secret@example.com");
    expect(JSON.stringify(response)).not.toContain("123456");
    expect((await at(TEST_NOW, ctx => feed(ctx, { since: occurredAt, facilityId }))).events).toHaveLength(0);
    expect((await at(TEST_NOW, ctx => feed(ctx, { since, facilityId: newId() }))).events).toHaveLength(0);
  });
});
