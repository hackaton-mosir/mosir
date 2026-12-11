import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { setupTestDb, truncateAll } from "./helpers/db";
import { accessFixture, fixtureReservation, installTrackB, TEST_NOW } from "./helpers/access-fixtures";
import { withCtx } from "@/src/core/ctx";
import { runDueJobs } from "@/src/core/jobs";
import { getEnv } from "@/src/core/env";
import { accessGrant, credentialAssignment, eventLog, job, simCode, reservation, occurrence } from "@/src/db/schema";
import { newId } from "@/src/core/ids";
import { ticket, simKeypad, simSetConnectivity, simDevices } from "@/src/modules/access";
import { putSetting } from "@/src/modules/settings";
import { choosePin } from "@/src/modules/access/domain";

const database = setupTestDb();
let dispose: () => void;
beforeAll(() => { dispose = installTrackB(); });
afterAll(() => dispose());
beforeEach(() => truncateAll(database));
async function prepare() {
  const fixture = await accessFixture(database);
  const booking = await fixtureReservation(database, fixture);
  await booking.emitHeld();
  const path = fixture.model.access.paths.find(p => p.name === fixture.model.access.path)!;
  const point = fixture.model.access.points.find(p => p.name === path.points[0])!;
  const deviceId = fixture.deviceIds.get(point.device)!;
  return { fixture, booking, deviceId };
}
const keypad = (deviceId: string, pin: string, at: string) => withCtx({ db: database, now: new Date(at) }, ctx => simKeypad(ctx, deviceId, pin));
describe("access assignments and device reconciliation", () => {
  it.each([4, 5, 6, 7, 8])("installs and opens a %i-digit PIN and snapshots settings before confirmation", async (length) => {
    const fixture = await accessFixture(database);
    const actor = { role: "school_admin" as const, schoolId: fixture.schoolId };
    await withCtx({ db: database, now: TEST_NOW }, ctx => putSetting(ctx, { facilityId: fixture.facilityId,
      key: "dlugosc_pinu", value: length, expectedVersion: 0, actor }));
    const booking = await fixtureReservation(database, fixture); await booking.emitHeld();
    // Change the setting while payment is pending: the existing grant must keep its length.
    await withCtx({ db: database, now: TEST_NOW }, ctx => putSetting(ctx, { facilityId: fixture.facilityId,
      key: "dlugosc_pinu", value: length === 8 ? 4 : 8, expectedVersion: 1, actor }));
    await booking.emitHeld(); // idempotent retry must not resnapshot the changed setting
    await booking.confirm(); await runDueJobs(TEST_NOW, { db: database });
    const original = (await ticket(database, booking.reservationId))!.pin;
    expect(original).toMatch(new RegExp(`^\\d{${length}}$`));
    const path = fixture.model.access.paths.find(p => p.name === fixture.model.access.path)!;
    const point = fixture.model.access.points.find(p => p.name === path.points[0])!;
    const deviceId = fixture.deviceIds.get(point.device)!;
    expect(await keypad(deviceId, original, "2026-12-15T18:00:00Z")).toEqual({ result: "opened" });
    const next = await fixtureReservation(database, fixture); await next.emitHeld(); await next.confirm();
    await runDueJobs(TEST_NOW, { db: database });
    expect((await ticket(database, next.reservationId))!.pin).toHaveLength(length === 8 ? 4 : 8);
    expect((await ticket(database, booking.reservationId))!.pin).toBe(original);
    // Both lengths coexist on the same device, including after offline operation.
    await withCtx({ db: database, now: TEST_NOW }, ctx => simSetConnectivity(ctx, deviceId, false));
    expect(await keypad(deviceId, original, "2026-12-15T18:00:00Z")).toEqual({ result: "opened" });
    expect(await keypad(deviceId, (await ticket(database, next.reservationId))!.pin, "2026-12-15T18:00:00Z")).toEqual({ result: "opened" });
  });
  it("held creates only one pending grant, confirmed schedules every path point", async () => {
    const { booking, fixture } = await prepare(); await booking.emitHeld();
    expect(await database.select().from(accessGrant)).toHaveLength(1);
    expect(await database.select().from(credentialAssignment)).toHaveLength(0);
    expect(await ticket(database, booking.reservationId)).toBeUndefined();
    await booking.confirm(); await booking.confirm();
    const expected = fixture.model.access.paths.find(p => p.name === fixture.model.access.path)!.points.length;
    expect(await database.select().from(credentialAssignment)).toHaveLength(expected);
    expect(await database.select().from(eventLog).where(eq(eventLog.type, "access.activated"))).toHaveLength(1);
    expect((await ticket(database, booking.reservationId))?.pin).toMatch(/^\d{4}$/);
  });
  it("I-A1 allocation increments PIN version when a path device already has its lookup", async () => {
    const { booking, fixture } = await prepare(); await booking.confirm();
    const second = await fixtureReservation(database, fixture); await second.emitHeld();
    const [grant] = await database.select().from(accessGrant).where(eq(accessGrant.reservationId, second.reservationId));
    const choice = choosePin({ secret: getEnv().PIN_SECRET_V1, grantId: grant.id, startVersion: 1, length: grant.pinLength, taken: new Set(), lookupSecret: getEnv().PIN_LOOKUP_SECRET });
    await database.update(credentialAssignment).set({ pinLookup: choice.lookup });
    await second.confirm();
    const [active] = await database.select().from(accessGrant).where(eq(accessGrant.id, grant.id));
    expect(active.pinVersion).toBeGreaterThan(choice.pinVersion);
    expect(active.pinLookup).not.toBe(choice.lookup);
  });
  it("I-A2 held → confirmed → reconcile → PIN opens only inside the half-open access window", async () => {
    const { booking, deviceId } = await prepare(); await booking.confirm();
    await runDueJobs(TEST_NOW, { db: database });
    const result = await ticket(database, booking.reservationId);
    expect(result?.windows).toEqual([{ from: "2026-12-15T17:50:00.000Z", to: "2026-12-15T19:05:00.000Z" }]);
    expect(await keypad(deviceId, result!.pin, "2026-12-15T17:49:00Z")).toEqual({ result: "rejected", reason: "outside_window" });
    expect(await keypad(deviceId, result!.pin, "2026-12-15T17:50:00Z")).toEqual({ result: "opened" });
    expect(await keypad(deviceId, result!.pin, "2026-12-15T19:05:00Z")).toEqual({ result: "rejected", reason: "outside_window" });
    expect(await keypad(deviceId, result!.pin, "2026-12-15T19:06:00Z")).toEqual({ result: "rejected", reason: "outside_window" });
    const events = await database.select().from(eventLog);
    expect(events.flatMap(event => Object.values(event.payload))).not.toContain(result!.pin);
    expect(JSON.stringify(await simDevices(database))).not.toContain('"pin":');
  });
  it("I-A3 offline installs stay pending with backoff and online schedules an immediate retry", async () => {
    const { booking, deviceId } = await prepare();
    await withCtx({ db: database, now: TEST_NOW }, ctx => simSetConnectivity(ctx, deviceId, false));
    await booking.confirm(); await runDueJobs(TEST_NOW, { db: database });
    expect((await database.select().from(credentialAssignment).where(eq(credentialAssignment.deviceId, deviceId)))[0].status).toBe("to_install");
    expect((await database.select().from(job).where(and(eq(job.type, "access.reconcile_device"), eq(job.status, "pending"))))[0].attempts).toBe(1);
    await withCtx({ db: database, now: TEST_NOW }, ctx => simSetConnectivity(ctx, deviceId, true));
    await runDueJobs(TEST_NOW, { db: database });
    expect((await database.select().from(credentialAssignment).where(eq(credentialAssignment.deviceId, deviceId)))[0].status).toBe("installed");
  });
  it("I-A4 offline device retains its installed code until connectivity returns", async () => {
    const { booking, deviceId } = await prepare(); await booking.confirm(); await runDueJobs(TEST_NOW, { db: database });
    const pin = (await ticket(database, booking.reservationId))!.pin;
    await withCtx({ db: database, now: TEST_NOW }, ctx => simSetConnectivity(ctx, deviceId, false));
    await database.update(reservation).set({ status: "cancelled" }).where(eq(reservation.id, booking.reservationId));
    await withCtx({ db: database, now: TEST_NOW }, ctx => ctx.emit("reservation.cancelled", { reservationId: booking.reservationId, occurrenceIds: [booking.occurrenceId], by: "customer", reason: "cancelled" }));
    await runDueJobs(TEST_NOW, { db: database });
    expect(await database.select().from(simCode).where(eq(simCode.deviceId, deviceId))).toHaveLength(1);
    expect(await keypad(deviceId, pin, "2026-12-15T18:00:00Z")).toEqual({ result: "opened" });
    await withCtx({ db: database, now: TEST_NOW }, ctx => simSetConnectivity(ctx, deviceId, true));
    await runDueJobs(TEST_NOW, { db: database });
    expect(await database.select().from(simCode).where(eq(simCode.deviceId, deviceId))).toHaveLength(0);
    expect(await keypad(deviceId, pin, "2026-12-15T18:01:00Z")).toEqual({ result: "rejected", reason: "unknown_code" });
  });
  it("expired grant is revoked without creating codes", async () => {
    const { booking } = await prepare();
    await withCtx({ db: database, now: TEST_NOW }, ctx => ctx.emit("reservation.expired", { reservationId: booking.reservationId, reason: "no_payment" }));
    expect((await database.select().from(accessGrant))[0].status).toBe("revoked");
    await booking.confirm();
    expect(await database.select().from(credentialAssignment)).toHaveLength(0);
  });
  it("window-ended job removes installed codes", async () => {
    const { booking } = await prepare(); await booking.confirm(); await runDueJobs(TEST_NOW, { db: database });
    await runDueJobs(new Date("2026-12-15T19:06:00Z"), { db: database });
    expect(await database.select().from(simCode)).toHaveLength(0);
    expect(await database.select().from(credentialAssignment).where(inArray(credentialAssignment.status, ["installed", "to_install", "to_remove"]))).toHaveLength(0);
  });
  it("conflict revokes only the affected occurrence, rebooking keeps the PIN and installs its new window", async () => {
    const { booking, fixture } = await prepare(); await booking.confirm(); await runDueJobs(TEST_NOW, { db: database });
    const originalPin = (await ticket(database, booking.reservationId))!.pin;
    await withCtx({ db: database, now: TEST_NOW }, ctx => ctx.emit("reservation.conflicted", { reservationId: booking.reservationId, occurrenceIds: [booking.occurrenceId] }));
    await runDueJobs(TEST_NOW, { db: database });
    expect(await database.select().from(simCode)).toHaveLength(0);
    expect((await database.select().from(accessGrant))[0].status).toBe("active");
    const id = newId(), start = "2026-12-16T18:00:00.000Z", end = "2026-12-16T19:00:00.000Z";
    await database.insert(occurrence).values({ id, reservationId: booking.reservationId, startsAt: new Date(start), endsAt: new Date(end), priceAmount: 12000, slotsCount: 2, status: "active" });
    const event = { reservationId: booking.reservationId, oldOccurrenceId: booking.occurrenceId, newOccurrence: { id, start, end } };
    await withCtx({ db: database, now: TEST_NOW }, ctx => ctx.emit("occurrence.rebooked", event));
    await withCtx({ db: database, now: TEST_NOW }, ctx => ctx.emit("occurrence.rebooked", event));
    await runDueJobs(TEST_NOW, { db: database });
    expect((await ticket(database, booking.reservationId))?.pin).toBe(originalPin);
    expect((await ticket(database, booking.reservationId))?.windows).toEqual([{ from: "2026-12-16T17:50:00.000Z", to: "2026-12-16T19:05:00.000Z" }]);
    expect(await database.select().from(simCode)).toHaveLength(fixture.model.access.paths.find(p => p.name === fixture.model.access.path)!.points.length);
  });
});
