import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { setupTestDb, truncateAll } from "./helpers/db";
import { accessFixture, TEST_NOW } from "./helpers/access-fixtures";
import { bootstrap } from "@/src/composition";
import { withCtx } from "@/src/core/ctx";
import { runDueJobs } from "@/src/core/jobs";
import { newId } from "@/src/core/ids";
import { alert, eventLog, serviceTask, simDevice } from "@/src/db/schema";
import { setPassageMode, simTamper, simKeypad, simSetConnectivity } from "@/src/modules/access";
import { overview, feed, takeServiceTask, completeServiceTask } from "@/src/modules/dispatch";
const database = setupTestDb();
beforeAll(bootstrap);
beforeEach(() => truncateAll(database));
const operatorId = newId();
const at = <T>(time: Date, fn: Parameters<typeof withCtx<T>>[1], staff = true) => withCtx({ db: database, now: time, ...(staff ? { actor: { kind: "staff" as const, id: operatorId } } : {}) }, fn);
async function prepare() {
  const fixture = await accessFixture(database);
  return { ...fixture, deviceId: fixture.deviceIds.get(fixture.model.access.devices.find(d => d.kind === "lock")!.name)! };
}
describe("tamper and passage mode", () => {
  it("deduplicates concurrent tamper alerts and equipment tasks, and exposes the incident in overview/feed", async () => {
    const { deviceId } = await prepare();
    await Promise.all([1, 2].map(() => at(TEST_NOW, ctx => simTamper(ctx, deviceId))));
    const alerts = await database.select().from(alert);
    expect(alerts).toMatchObject([{ type: "TAMPER", severity: "error" }]);
    const tasks = await database.select().from(serviceTask);
    expect(tasks).toHaveLength(1);
    expect(tasks[0].bring).toContain("Zapasowa kłódka");
    expect(tasks[0].alertId).toBe(alerts[0].id);
    expect((await at(TEST_NOW, overview)).alerts).toMatchObject([{ type: "TAMPER" }]);
    expect((await at(TEST_NOW, ctx => feed(ctx))).events.some(e => e.type === "device.tampered" && e.severity === "error")).toBe(true);
    await at(TEST_NOW, ctx => takeServiceTask(ctx, tasks[0].id));
    await at(TEST_NOW, ctx => completeServiceTask(ctx, tasks[0].id, "Wymieniono kłódkę"));
    expect((await database.select().from(alert))[0].status).toBe("resolved");
    await at(TEST_NOW, ctx => simTamper(ctx, deviceId));
    expect(await database.select().from(alert)).toHaveLength(2);
    expect(await database.select().from(serviceTask)).toHaveLength(2);
  });
  it("opens without a PIN even with a blocked keypad, audits actor/reason, then closes at the business deadline", async () => {
    const { deviceId } = await prepare();
    const until = new Date(+TEST_NOW + 120_000);
    await database.update(simDevice).set({ keypadLockedUntil: new Date(+until + 60_000) }).where(eq(simDevice.deviceId, deviceId));
    await at(TEST_NOW, ctx => setPassageMode(ctx, deviceId, until, "Turniej"));
    expect(await at(TEST_NOW, ctx => simKeypad(ctx, deviceId, "anything"))).toEqual({ result: "opened" });
    expect((await at(TEST_NOW, overview)).facilities[0].devices.find(d => d.id === deviceId)?.passageUntil).toBe(until.toISOString());
    const [audit] = await database.select().from(eventLog).where(eq(eventLog.type, "lock.passage_changed"));
    expect(audit).toMatchObject({ actor: { kind: "staff", id: operatorId }, payload: { reason: "Turniej", operatorId } });
    await runDueJobs(until, { db: database, advanceClock: true });
    expect((await database.select().from(simDevice).where(eq(simDevice.deviceId, deviceId)))[0]).toMatchObject({ locked: true, passageUntil: null });
    expect(await at(until, ctx => simKeypad(ctx, deviceId, "anything"))).toMatchObject({ result: "rejected" });
  });
  it("requires staff, online hardware, a reason and a bounded future end", async () => {
    const { deviceId } = await prepare();
    const until = new Date(+TEST_NOW + 60_000);
    await expect(at(TEST_NOW, ctx => setPassageMode(ctx, deviceId, until, "Turniej"), false)).rejects.toMatchObject({ code: "forbidden" });
    await expect(at(TEST_NOW, ctx => setPassageMode(ctx, deviceId, until, " "))).rejects.toMatchObject({ code: "validation_failed" });
    await expect(at(TEST_NOW, ctx => setPassageMode(ctx, deviceId, TEST_NOW, "Turniej"))).rejects.toMatchObject({ code: "validation_failed" });
    await at(TEST_NOW, ctx => simSetConnectivity(ctx, deviceId, false));
    await expect(at(TEST_NOW, ctx => setPassageMode(ctx, deviceId, until, "Turniej"))).rejects.toMatchObject({ code: "wrong_status" });
  });
  it("ignores old expiry jobs after extension and supports ending early", async () => {
    const { deviceId } = await prepare();
    const first = new Date(+TEST_NOW + 60_000), later = new Date(+TEST_NOW + 120_000);
    await at(TEST_NOW, ctx => setPassageMode(ctx, deviceId, first, "Lekcje"));
    await at(TEST_NOW, ctx => setPassageMode(ctx, deviceId, later, "Dogrywka"));
    await runDueJobs(first, { db: database, advanceClock: true });
    expect((await database.select().from(simDevice).where(eq(simDevice.deviceId, deviceId)))[0].passageUntil).toEqual(later);
    await at(first, ctx => setPassageMode(ctx, deviceId, null, "Koniec turnieju"));
    await runDueJobs(later, { db: database, advanceClock: true });
    expect((await database.select().from(simDevice).where(eq(simDevice.deviceId, deviceId)))[0]).toMatchObject({ locked: true, passageUntil: null });
    expect(await database.select().from(eventLog).where(eq(eventLog.type, "lock.passage_changed"))).toHaveLength(3);
  });
  it("ends locally while offline", async () => {
    const { deviceId } = await prepare();
    const until = new Date(+TEST_NOW + 60_000);
    await at(TEST_NOW, ctx => setPassageMode(ctx, deviceId, until, "Lekcje"));
    await at(TEST_NOW, ctx => simSetConnectivity(ctx, deviceId, false));
    await runDueJobs(until, { db: database, advanceClock: true });
    expect((await database.select().from(simDevice).where(eq(simDevice.deviceId, deviceId)))[0]).toMatchObject({ locked: true, passageUntil: null });
  });
});
