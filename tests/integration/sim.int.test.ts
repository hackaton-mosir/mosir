import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { setupTestDb, truncateAll } from "./helpers/db";
import { accessFixture, fixtureReservation, installTrackB, TEST_NOW } from "./helpers/access-fixtures";
import { withCtx } from "@/src/core/ctx";
import { runDueJobs } from "@/src/core/jobs";
import { simCode, simDevice, device, eventLog } from "@/src/db/schema";
import { createSimDriver, CapacityExceededError, DeviceOfflineError, ticket, simKeypad, simSetConnectivity, simSetBattery, simIntercom, simDevices, remoteUnlock } from "@/src/modules/access";

const database = setupTestDb();
let dispose: () => void;
beforeAll(() => { dispose = installTrackB(); });
afterAll(() => dispose());
beforeEach(() => truncateAll(database));
async function prepare() {
  const fixture = await accessFixture(database);
  const booking = await fixtureReservation(database, fixture); await booking.emitHeld(); await booking.confirm();
  await runDueJobs(TEST_NOW, { db: database });
  const [assignment] = await database.select().from(simCode);
  return { fixture, booking, deviceId: assignment.deviceId };
}
describe("simulated lock hardware", () => {
  it("locks keypad for five minutes after five failed attempts in ten minutes", async () => {
    const { deviceId, booking } = await prepare();
    const validPin = (await ticket(database, booking.reservationId))!.pin;
    const at = new Date("2026-12-15T18:00:00Z");
    for (let i = 0; i < 5; i++) expect(await withCtx({ db: database, now: at }, ctx => simKeypad(ctx, deviceId, "wrong"))).toEqual({ result: "rejected", reason: "unknown_code" });
    expect(await withCtx({ db: database, now: new Date(+at + 299_999) }, ctx => simKeypad(ctx, deviceId, validPin))).toEqual({ result: "rejected", reason: "keypad_locked" });
    expect(await withCtx({ db: database, now: new Date(+at + 300_000) }, ctx => simKeypad(ctx, deviceId, validPin))).toEqual({ result: "opened" });
    expect((await database.select().from(simDevice).where(eq(simDevice.deviceId, deviceId)))[0].keypadLockedUntil).toEqual(new Date(+at + 300_000));
  });
  it("attempts older than ten minutes do not lock the keypad", async () => {
    const { deviceId } = await prepare();
    for (let i = 0; i < 5; i++) await withCtx({ db: database, now: new Date(+TEST_NOW + i * 660_000) }, ctx => simKeypad(ctx, deviceId, "wrong"));
    expect((await database.select().from(simDevice).where(eq(simDevice.deviceId, deviceId)))[0].keypadLockedUntil).toBeNull();
  });
  it("driver install/remove is idempotent by ref and enforces the 150 code limit", async () => {
    const { deviceId } = await prepare();
    const code = { pin: "482903", from: TEST_NOW, to: new Date(+TEST_NOW + 100_000), ref: "stable-ref" };
    const install = () => withCtx({ db: database, now: TEST_NOW }, ctx => createSimDriver(ctx.tx).installCode({ id: deviceId }, code));
    expect(await install()).toEqual({ ref: "stable-ref" });
    expect(await install()).toEqual({ ref: "stable-ref" });
    expect(await database.select().from(simCode).where(eq(simCode.ref, "stable-ref"))).toHaveLength(1);
    await withCtx({ db: database, now: TEST_NOW }, async ctx => {
      const driver = createSimDriver(ctx.tx);
      for (let i = 0; i < 148; i++) await driver.installCode({ id: deviceId }, { ...code, ref: `code-${i}` });
    });
    await expect(withCtx({ db: database, now: TEST_NOW }, ctx => createSimDriver(ctx.tx).installCode({ id: deviceId }, { ...code, ref: "over-capacity" }))).rejects.toBeInstanceOf(CapacityExceededError);
    await withCtx({ db: database, now: TEST_NOW }, async ctx => {
      const driver = createSimDriver(ctx.tx);
      await driver.removeCode({ id: deviceId }, "stable-ref"); await driver.removeCode({ id: deviceId }, "stable-ref");
      await driver.installCode({ id: deviceId }, { ...code, ref: "replacement" });
    });
  });
  it("offline driver rejects install, remove, unlock and switch without altering local memory", async () => {
    const { deviceId } = await prepare();
    const [existing] = await database.select().from(simCode).where(eq(simCode.deviceId, deviceId));
    await withCtx({ db: database, now: TEST_NOW }, ctx => simSetConnectivity(ctx, deviceId, false));
    for (const command of [
      (driver: ReturnType<typeof createSimDriver>) => driver.installCode({ id: deviceId }, { pin: "482903", from: TEST_NOW, to: new Date(+TEST_NOW + 10000), ref: "new" }),
      (driver: ReturnType<typeof createSimDriver>) => driver.removeCode({ id: deviceId }, existing.ref),
      (driver: ReturnType<typeof createSimDriver>) => driver.remoteUnlock({ id: deviceId }, "Test"),
      (driver: ReturnType<typeof createSimDriver>) => driver.setSwitch({ id: deviceId }, true),
    ]) await expect(withCtx({ db: database, now: TEST_NOW }, async ctx => { await command(createSimDriver(ctx.tx)); })).rejects.toBeInstanceOf(DeviceOfflineError);
    expect(await database.select().from(simCode).where(eq(simCode.deviceId, deviceId))).toHaveLength(1);
  });
  it("battery and intercom emit facility events; remote unlock requires reason and runs as a job", async () => {
    const { deviceId } = await prepare();
    await expect(withCtx({ db: database, now: TEST_NOW }, ctx => remoteUnlock(ctx, deviceId, " ", "operator"))).rejects.toMatchObject({ code: "validation_failed" });
    await expect(withCtx({ db: database, now: TEST_NOW }, ctx => simSetBattery(ctx, deviceId, 101))).rejects.toMatchObject({ code: "validation_failed" });
    await withCtx({ db: database, now: TEST_NOW }, async ctx => {
      await simSetBattery(ctx, deviceId, 18); await simIntercom(ctx, deviceId); await remoteUnlock(ctx, deviceId, "Awaryjne wejście", "operator");
    });
    expect((await database.select().from(device).where(eq(device.id, deviceId)))[0].batteryPct).toBe(18);
    expect((await database.select().from(simDevice).where(eq(simDevice.deviceId, deviceId)))[0].locked).toBe(true);
    await runDueJobs(TEST_NOW, { db: database });
    expect((await database.select().from(simDevice).where(eq(simDevice.deviceId, deviceId)))[0].locked).toBe(false);
    expect((await database.select().from(eventLog).where(eq(eventLog.type, "lock.opened")))[0].payload).toMatchObject({ by: "remote", reason: "Awaryjne wejście", operatorId: "operator" });
    const result = await simDevices(database, "orlik-husarska");
    expect(result.length).toBeGreaterThan(0);
    expect(JSON.stringify(result)).not.toContain('"pin"');
  });
  it("online switch command sets the simulator state", async () => {
    const { deviceId } = await prepare();
    await withCtx({ db: database, now: TEST_NOW }, ctx => createSimDriver(ctx.tx).setSwitch({ id: deviceId }, true));
    expect((await database.select().from(simDevice).where(eq(simDevice.deviceId, deviceId)))[0].switchOn).toBe(true);
  });
});
